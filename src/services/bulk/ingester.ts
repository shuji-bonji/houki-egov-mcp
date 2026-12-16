/**
 * Bulk zip → SQLite ingester — Phase 2-5
 *
 * `ZipReader` から CSV (法令一覧) と各 XML を読み出し、laws / articles / laws_fts
 * テーブルに upsert する。articles_fts は trigger で自動同期される。
 *
 * 設計判断 (PHASE2-DESIGN.md §3 + §5.1, FOLLOWUP §2):
 *  - PK は `law_revision_id` (= `{lawId}_{enforcementDate}_{amendmentLawId}`)
 *  - bulk zip は 1 法令 = 1 revision を持つので、同じ revision_id が来たら content_hash
 *    比較で no-op 判定 (transaction を無駄にしない)
 *  - `current_revision_status` は CSV の `unenforced` フラグから簡易判定
 *    (`unenforced=true` → `UnEnforced`、それ以外 → `CurrentEnforced`)
 *    ※ これは "近似" — 正確には API /law_revisions/{lawId} で `PreviousEnforced` /
 *       `Repeal` を区別すべきだが、Phase 2-5 の範囲外。Phase 2-13 (API enrichment)
 *       で精緻化する
 *    同じ法令の現行の版は、施行日が最も新しい 1 つだけにします（SPEC-EGOV-CLI-BULK-DOWNLOAD-016）
 *  - XML が前回と同じ版でも、DB で `UnEnforced` の版が CSV の `unenforced` を空にして届いたら、
 *    状態だけを `CurrentEnforced` にします（SPEC-EGOV-CLI-BULK-DOWNLOAD-031。v0.19.1）。
 *    e-Gov は施行日の当日の差分に、同じ版を同じ XML のまま、未施行の欄を空にしてもう一度入れるためです。
 *    条の本文・索引・`content_hash`・`fetched_at`・`updated` は書き換えず、`unchanged` と
 *    `status_changed` に数えます。欄が `○` で届いても、現行・前の版を `UnEnforced` に戻しません
 *  - 全件の取り込み (`fullSnapshot: true`) では、CSV の全行の後に、全件の CSV に無い `UnEnforced` の版のうち
 *    同じ法令の現行の版の施行日以前のものを `PreviousEnforced` にします（SPEC-EGOV-CLI-BULK-DOWNLOAD-033。
 *    v0.19.1）。全件の zip は施行済みで置き換わった前の版を入れないためです
 *  - `repeal_status` は `'None'` 固定 (API 拡張で更新)
 *  - `updated` は ingester 実行時刻 (`fetched_at` と同じ) を proxy として入れる
 *  - `promulgation_date` は XML 属性 (Era + Year + PromulgateMonth + PromulgateDay) から
 *    西暦 ISO date を構築。Era → Gregorian 変換テーブルを内蔵。作れないときは NULL
 *  - `db.transaction()` で 100 件単位の batch 化 (大量法令でも spike なくこなす)
 *  - 既存 articles は INSERT 前に DELETE で全置換 (revision の本文差し替え用)
 *  - laws_fts は standalone なので INSERT/UPDATE 時に手動で同期する
 *  - Phase 2-7 (v0.5.0): `articles.body` と `laws_fts` の各列は
 *    `@shuji-bonji/houki-abbreviations` の `normalizeJpText` を通して投入する
 *    (Normalize-everywhere — 検索側 `law-search.ts` も同じ関数で query を正規化する)。
 *    `body_raw` / `laws.law_title` 等の表示用列は原文のまま
 */

import { createHash } from 'node:crypto';
import { normalizeJpText } from '@shuji-bonji/houki-abbreviations';
import type DatabaseT from 'better-sqlite3';

import { readIngestVersion, writeIngestVersion } from '../../db/schema.js';
import { type AllLawListRow, parseAllLawList } from './csv-parser.js';
import { type ParsedLaw, parseLawXml } from './xml-parser.js';
import type { ZipReader } from './zip-reader.js';

/** ingester オプション */
export interface IngestZipOptions {
  /** SQLite DB (initSchema 済み) */
  db: DatabaseT.Database;
  /** zip エントリ (production: openZipFile, test: createMemoryZip) */
  zip: ZipReader;
  /** sync_state.bulk_source に書き込む値 (default `'all_xml'`) */
  source?: 'all_xml' | 'incremental';
  /** ingester 実行時刻 (default `new Date().toISOString()`)。テスト deterministic 化用 */
  nowIso?: string;
  /** 進捗 callback */
  onProgress?: (event: IngestProgress) => void;
  /** XML パース失敗時の挙動 (default `'skip'`)。`'throw'` で全停止 */
  onXmlError?: 'skip' | 'throw';
  /** 1 transaction で commit する law 件数 (default 200) */
  batchSize?: number;
  /**
   * ingest 後に sync_state を書き換えるか (default true)。
   * `--sync` は日ごとに自分で `upsertSyncState` を呼び、`--bulk-download-by-date` は同期の状態を
   * 変えない（SPEC-EGOV-CLI-BULK-DOWNLOAD-018）ので、どちらも false を渡す
   */
  updateSyncState?: boolean;
  /**
   * 同期の状態の基準の時刻 (ISO 8601。default `nowIso`)。
   * `--bulk-download-everything` は全件の zip の取得を始めた時刻を渡す。`last_sync_date` はこの時刻の
   * 日本時間の日付、`last_full_dl_at` はこの時刻になる（SPEC-EGOV-CLI-BULK-DOWNLOAD-017）
   */
  syncBaseIso?: string;
  /**
   * 全件の zip の取り込みかどうかです (default false)。`--bulk-download-everything` だけが true を渡します。
   * true なら、CSV の全行の後に、CSV に無い未施行の版のうち同じ法令の現行の版の施行日以前のものを
   * PreviousEnforced にします（SPEC-EGOV-CLI-BULK-DOWNLOAD-033）。
   * `source` の既定値 `'all_xml'` で呼ぶ取り込みがこの処理を通らないように、`source` とは分けています
   */
  fullSnapshot?: boolean;
}

/** 進捗イベント */
export interface IngestProgress {
  /** これまで処理した法令数 */
  processed: number;
  /** 全体の予定件数 (CSV から推定) */
  total: number;
  /** 今 commit した直前の law_revision_id (デバッグ用) */
  lastLawRevisionId?: string;
}

/** ingester 結果サマリ */
export interface IngestResult {
  /** CSV 行数 (= 期待値) */
  csvRows: number;
  /** XML を読み込めた件数 */
  xmlSeen: number;
  /** content_hash 一致で no-op skip した件数（状態だけを書き換えた版も含む） */
  unchanged: number;
  /**
   * 状態（current_revision_status）だけを書き換えた版の数です。
   * 同じ XML で未施行の欄が空になって届いた未施行の版（SPEC-EGOV-CLI-BULK-DOWNLOAD-031。`unchanged` の内数）と、
   * 全件の取り込みで前の版にした、CSV に無い未施行の版（SPEC-EGOV-CLI-BULK-DOWNLOAD-033。`unchanged` に入りません）を数えます
   */
  status_changed: number;
  /** INSERT or UPDATE した件数 */
  upserted: number;
  /** XML パース失敗で skip した件数 (`onXmlError='skip'` 時) */
  failed: number;
  /** ingester 全体の所要時間 ms */
  durationMs: number;
}

/** zip 内 CSV ファイル名候補 (full / incremental どちらでも拾える) */
const CSV_PATTERN = /(?:^|\/)([^/]*\.csv)$/i;

/**
 * ingest ロジックのバージョン。content_hash の入力に混ぜる。
 *
 * XML パーサーや normalize の変更で「同じ XML から違う行が生成される」ようになったときに上げる。
 * 上げると全法令の content_hash が変わり、`--bulk-download-everything` の再実行で
 * 全件が再 ingest される (スキーマを DROP せずに済む)。
 *
 * 版の状態（`current_revision_status`）だけの変化では上げません。v0.19.1 で施行日の当日に配り直される版の
 * 状態を取り込むようにしたときも上げていません（状態は content_hash と別に比べます。SPEC-EGOV-CLI-BULK-DOWNLOAD-031）。
 *
 * - 1: v0.5.0 (normalize 適用)
 * - 2: v0.5.1 (xml-parser が Part (編) 配下の Article を拾うよう修正)
 * - 3: v0.21.1 (読みと傍点のルビを捨て、文の途中のルビ・上付き・下付き・傍線・数式の字を元の位置に置く。
 *      SPEC-EGOV-CLI-BULK-DOWNLOAD-034・035、#124)
 * - 4: v0.22.0 (前文・附則の別表・附則の様式・附則の付録・別記の書式・付録を取り込む。
 *      SPEC-EGOV-CLI-BULK-DOWNLOAD-036・037・038、#132)
 * - 5: v0.22.1 (本文の字を XML に書かれた順に並べる。号・表・引用が交互に並ぶ箇所と、文の途中の引用。
 *      SPEC-EGOV-CLI-BULK-DOWNLOAD-040、#134)
 *
 * v0.22.0 から、全件の取り込み（`fullSnapshot: true`）を終えると、この値を `schema_meta` の
 * `ingest_version` に記録します（SPEC-EGOV-CLI-BULK-DOWNLOAD-039・SPEC-EGOV-DB-SCHEMA-030）。
 * `search_fulltext` と `--status` は、記録が無いか古い DB に入れ直しを案内します（#133）
 */
export const INGEST_VERSION = 5;

/** DB の取り込みの版と、この houki-egov-mcp の取り込みの版（SPEC-EGOV-SEARCH-FULLTEXT-045） */
export interface IngestInfo {
  /** DB に記録された取り込みの版。記録が無い・整数として読めないときは null */
  db_version: number | null;
  /** この houki-egov-mcp の取り込みの版（INGEST_VERSION） */
  current_version: number;
  /** db_version が null か、current_version より小さい */
  outdated: boolean;
}

/** DB の取り込みの版の記録を読んで、入れ直しが要るかを返す。DB には書き込まない */
export function readIngestInfo(db: DatabaseT.Database): IngestInfo {
  const dbVersion = readIngestVersion(db);
  return {
    db_version: dbVersion,
    current_version: INGEST_VERSION,
    outdated: dbVersion === null || dbVersion < INGEST_VERSION,
  };
}

/** 西暦変換用の元号オフセット */
const ERA_OFFSETS: Record<string, number> = {
  Meiji: 1867, // Meiji 1 = 1868
  Taisho: 1911, // Taisho 1 = 1912
  Showa: 1925, // Showa 1 = 1926
  Heisei: 1988, // Heisei 1 = 1989
  Reiwa: 2018, // Reiwa 1 = 2019
};

/**
 * ZipReader から CSV + XML を読んで DB に ingest する。
 *
 * @returns 各種カウンタを含む `IngestResult`
 * @throws `onXmlError='throw'` 時 / CSV が見つからない / DB 失敗
 */
export async function ingestZip(opts: IngestZipOptions): Promise<IngestResult> {
  const {
    db,
    zip,
    source = 'all_xml',
    nowIso = new Date().toISOString(),
    onProgress,
    onXmlError = 'skip',
    batchSize = 200,
    updateSyncState = true,
    syncBaseIso = nowIso,
    fullSnapshot = false,
  } = opts;

  const start = Date.now();

  // 1) zip 内のエントリを一旦 path → buffer の遅延参照に集める。
  //    streaming のためメモリには載せず、buffer() 関数だけ取る。
  let csvBuffer: Buffer | undefined;
  const xmlEntries = new Map<string, () => Promise<Buffer>>(); // basename(.xml) → reader

  for await (const entry of zip) {
    if (entry.isDirectory) continue;
    if (entry.path.toLowerCase().endsWith('.csv')) {
      // 最初に見つかった CSV を採用 (full / incremental 共に top-level に 1 つだけ)
      if (!csvBuffer) {
        csvBuffer = await entry.read();
      }
      continue;
    }
    if (entry.path.toLowerCase().endsWith('.xml')) {
      // 重複防止のため basename 単位で記録
      const fileName = baseName(entry.path);
      xmlEntries.set(fileName, () => entry.read());
    }
  }

  if (!csvBuffer) {
    throw new IngestError('zip 内に CSV (法令一覧) が見つかりません');
  }

  // 2) CSV を完全に parse する。skipMalformed=true で部分的破損を許容。
  const csvRows = parseAllLawList(csvBuffer, { skipMalformed: true });
  if (csvRows.length === 0) {
    throw new IngestError('CSV を parse した結果 0 行でした');
  }

  // 3) law_revision_id でインデックス
  const csvByRevisionId = new Map<string, AllLawListRow>();
  for (const row of csvRows) {
    csvByRevisionId.set(row.law_revision_id, row);
  }

  // 4) statements の事前準備
  const upsertLaw = db.prepare(`
    INSERT INTO laws (
      law_revision_id, law_id, law_type, law_num, law_title, law_title_kana,
      abbrev, category, promulgation_date, amendment_promulgate_date,
      amendment_enforcement_date, amendment_scheduled_enforcement_date,
      current_revision_status, repeal_status, repeal_date, remain_in_force,
      amendment_type, updated, fetched_at, content_hash
    ) VALUES (
      @law_revision_id, @law_id, @law_type, @law_num, @law_title, @law_title_kana,
      @abbrev, @category, @promulgation_date, @amendment_promulgate_date,
      @amendment_enforcement_date, @amendment_scheduled_enforcement_date,
      @current_revision_status, @repeal_status, @repeal_date, @remain_in_force,
      @amendment_type, @updated, @fetched_at, @content_hash
    )
    ON CONFLICT(law_revision_id) DO UPDATE SET
      law_title = excluded.law_title,
      law_title_kana = excluded.law_title_kana,
      abbrev = excluded.abbrev,
      category = excluded.category,
      promulgation_date = excluded.promulgation_date,
      amendment_promulgate_date = excluded.amendment_promulgate_date,
      amendment_enforcement_date = excluded.amendment_enforcement_date,
      amendment_scheduled_enforcement_date = excluded.amendment_scheduled_enforcement_date,
      current_revision_status = excluded.current_revision_status,
      repeal_status = excluded.repeal_status,
      remain_in_force = excluded.remain_in_force,
      amendment_type = excluded.amendment_type,
      updated = excluded.updated,
      fetched_at = excluded.fetched_at,
      content_hash = excluded.content_hash
  `);

  const deleteArticles = db.prepare('DELETE FROM articles WHERE law_revision_id = ?');
  const insertArticle = db.prepare(`
    INSERT INTO articles (law_revision_id, article_num, caption, chapter_path, ord, body, body_raw)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const deleteLawsFts = db.prepare('DELETE FROM laws_fts WHERE law_revision_id = ?');
  const insertLawsFts = db.prepare(`
    INSERT INTO laws_fts (law_revision_id, law_title, law_title_kana, abbrev, law_num, category)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const selectExisting = db.prepare(
    'SELECT content_hash, current_revision_status FROM laws WHERE law_revision_id = ?'
  );
  // 状態だけの更新（SPEC-EGOV-CLI-BULK-DOWNLOAD-031）。content_hash・fetched_at・updated、
  // 条の本文と索引は触らない
  const markCurrent = db.prepare(
    `UPDATE laws SET current_revision_status = 'CurrentEnforced' WHERE law_revision_id = ?`
  );
  const selectRevisionKey = db.prepare(
    'SELECT law_id, amendment_enforcement_date FROM laws WHERE law_revision_id = ?'
  );
  // 同じ法令の現行の版は、施行日が最も新しい 1 つだけにする。
  // 差分 zip で新しい版 (別の law_revision_id) が現行として届いたら、施行日がそれより前の版を
  // PreviousEnforced に落とす。落とさないと search_fulltext の revision 重複対策
  // (CurrentEnforced に絞る) をすり抜けて同じ法令が 2 度ヒットする。
  // 逆に、施行日がより新しい現行の版がすでにあるなら、届いた版のほうを PreviousEnforced にする
  // (1 つの zip に同じ法令の版が複数並ぶ場合の順序に依らないため。施行日の無い行は比べない)
  const demoteOlderRevisions = db.prepare(`
    UPDATE laws SET current_revision_status = 'PreviousEnforced'
    WHERE law_id = ? AND law_revision_id <> ? AND current_revision_status = 'CurrentEnforced'
      AND amendment_enforcement_date < ?
  `);
  const demoteIfNewerExists = db.prepare(`
    UPDATE laws SET current_revision_status = 'PreviousEnforced'
    WHERE law_revision_id = ? AND EXISTS (
      SELECT 1 FROM laws l2
      WHERE l2.law_id = ? AND l2.law_revision_id <> ?
        AND l2.current_revision_status = 'CurrentEnforced'
        AND l2.amendment_enforcement_date > ?
    )
  `);

  /** 現行になった版について、同じ法令の現行の版を 1 つにそろえる（SPEC-EGOV-CLI-BULK-DOWNLOAD-016） */
  const keepOneCurrent = (
    lawId: string,
    lawRevisionId: string,
    enforcementDate: string | null
  ): void => {
    if (!enforcementDate) return;
    demoteOlderRevisions.run(lawId, lawRevisionId, enforcementDate);
    demoteIfNewerExists.run(lawRevisionId, lawId, lawRevisionId, enforcementDate);
  };

  // 5) batch transaction。CSV の順を保つため、状態だけの更新も同じバッチで順に処理する
  const ingestBatch = db.transaction((items: PreparedItem[]) => {
    for (const item of items) {
      if (item.kind === 'status') {
        markCurrent.run(item.lawRevisionId);
        // 施行日は DB の値を使う（版の ID が同じなので CSV の施行日と同じ）
        const key = selectRevisionKey.get(item.lawRevisionId) as
          | { law_id: string; amendment_enforcement_date: string | null }
          | undefined;
        if (key) keepOneCurrent(key.law_id, item.lawRevisionId, key.amendment_enforcement_date);
        continue;
      }
      upsertLaw.run(item.lawRow);
      if (item.lawRow.current_revision_status === 'CurrentEnforced') {
        const { law_id, law_revision_id, amendment_enforcement_date } = item.lawRow;
        keepOneCurrent(law_id, law_revision_id, amendment_enforcement_date);
      }
      // articles 全置換
      deleteArticles.run(item.lawRow.law_revision_id);
      let ord = 1;
      for (const a of item.parsed.articles) {
        insertArticle.run(
          item.lawRow.law_revision_id,
          a.article_num,
          a.caption,
          a.chapter_path,
          ord++,
          normalizeJpText(a.body_raw), // body: 検索用 (normalize 済み)
          a.body_raw // body_raw: 表示用 (原文)
        );
      }
      // laws_fts 全置換
      deleteLawsFts.run(item.lawRow.law_revision_id);
      insertLawsFts.run(
        item.lawRow.law_revision_id,
        normalizeJpText(item.lawRow.law_title),
        normalizeNullable(item.lawRow.law_title_kana),
        normalizeNullable(item.lawRow.abbrev),
        normalizeJpText(item.lawRow.law_num),
        normalizeNullable(item.lawRow.category)
      );
    }
  });

  // 6) ループ本体
  let xmlSeen = 0;
  let unchanged = 0;
  let statusChanged = 0;
  let upserted = 0;
  let failed = 0;
  let lastRevisionId: string | undefined;
  let batch: PreparedItem[] = [];

  for (const csvRow of csvRows) {
    const revisionId = csvRow.law_revision_id;
    const xmlReader = findXmlReader(xmlEntries, revisionId);
    if (!xmlReader) {
      // XML ファイルが zip に存在しない (空フォルダ等) → skip
      failed++;
      continue;
    }

    let xmlContent: Buffer;
    let parsed: ParsedLaw;
    try {
      xmlContent = await xmlReader();
      parsed = parseLawXml(xmlContent.toString('utf-8'));
    } catch (err) {
      if (onXmlError === 'throw') {
        throw new IngestError(`XML parse failed for ${revisionId}: ${(err as Error).message}`, err);
      }
      failed++;
      continue;
    }
    xmlSeen++;
    const contentHash = contentHashOf(xmlContent);

    // content_hash 比較で no-op 判定（SPEC-EGOV-CLI-BULK-DOWNLOAD-014）
    const existing = selectExisting.get(revisionId) as
      | { content_hash: string; current_revision_status: string }
      | undefined;
    if (existing && existing.content_hash === contentHash) {
      unchanged++;
      // 同じ XML でも、未施行の版が未施行の欄を空にして届いたら状態だけを現行にする
      // （SPEC-EGOV-CLI-BULK-DOWNLOAD-031。e-Gov は施行日の当日の差分に同じ版を配り直す）。
      // 欄が ○ で届いても、現行・前の版を未施行に戻さない
      if (existing.current_revision_status === 'UnEnforced' && !csvRow.unenforced) {
        statusChanged++;
        batch.push({ kind: 'status', lawRevisionId: revisionId });
        lastRevisionId = revisionId;
      }
    } else {
      const lawRow = buildLawRow({
        csvRow,
        parsed,
        contentHash,
        nowIso,
      });
      batch.push({ kind: 'upsert', lawRow, parsed });
      upserted++;
      lastRevisionId = revisionId;
    }

    if (batch.length >= batchSize) {
      ingestBatch(batch);
      batch = [];
      onProgress?.({
        processed: xmlSeen,
        total: csvRows.length,
        lastLawRevisionId: lastRevisionId,
      });
    }
  }

  if (batch.length > 0) {
    ingestBatch(batch);
    onProgress?.({
      processed: xmlSeen,
      total: csvRows.length,
      lastLawRevisionId: lastRevisionId,
    });
  }

  // 7) 全件の取り込みでは、全件の CSV に無い未施行の版を前の版にする（SPEC-EGOV-CLI-BULK-DOWNLOAD-033）。
  //    全件の zip は現行の版と未施行の版だけを入れるので、CSV に無い未施行の版は施行されて置き換わった版
  if (fullSnapshot) {
    statusChanged += demoteReplacedUnenforced(db, csvByRevisionId);
    // CSV のすべての行を処理し終えたので、取り込みの版を記録する（SPEC-EGOV-CLI-BULK-DOWNLOAD-039）。
    // 差分の取り込み（--sync・--bulk-download-by-date）は記録を作らず、書き換えない
    writeIngestVersion(db, INGEST_VERSION);
  }

  // 8) sync_state を更新 (差分 zip の CSV は当日更新分だけなので total_laws は DB の件数を使う)
  if (updateSyncState) {
    upsertSyncState(db, {
      last_sync_date: jstDateOf(syncBaseIso),
      last_full_dl_at: source === 'all_xml' ? syncBaseIso : null,
      total_laws: source === 'all_xml' ? csvRows.length : countLaws(db),
      bulk_source: source,
    });
  }

  await zip.close();

  return {
    csvRows: csvRows.length,
    xmlSeen,
    unchanged,
    status_changed: statusChanged,
    upserted,
    failed,
    durationMs: Date.now() - start,
  };
}

/**
 * 全件の CSV に無い UnEnforced の版のうち、同じ法令に CurrentEnforced の版があり、施行日がその版の
 * 施行日以前（同じ日を含む）のものを PreviousEnforced にします（SPEC-EGOV-CLI-BULK-DOWNLOAD-033）。
 * 施行日の無い版、現行の版の無い法令の版、施行日が現行の版より後の版は残します。
 *
 * @returns PreviousEnforced にした版の数
 */
function demoteReplacedUnenforced(
  db: DatabaseT.Database,
  csvByRevisionId: Map<string, AllLawListRow>
): number {
  const candidates = db
    .prepare(
      `SELECT u.law_revision_id FROM laws u
       WHERE u.current_revision_status = 'UnEnforced'
         AND u.amendment_enforcement_date IS NOT NULL
         AND EXISTS (
           SELECT 1 FROM laws c
           WHERE c.law_id = u.law_id
             AND c.current_revision_status = 'CurrentEnforced'
             AND c.amendment_enforcement_date >= u.amendment_enforcement_date
         )`
    )
    .all() as Array<{ law_revision_id: string }>;
  const targets = candidates.map((r) => r.law_revision_id).filter((id) => !csvByRevisionId.has(id));
  if (targets.length === 0) return 0;

  const demote = db.prepare(
    `UPDATE laws SET current_revision_status = 'PreviousEnforced'
     WHERE law_revision_id = ? AND current_revision_status = 'UnEnforced'`
  );
  const run = db.transaction((ids: string[]) => {
    let n = 0;
    for (const id of ids) n += demote.run(id).changes;
    return n;
  });
  return run(targets);
}

/** ingester 専用エラー */
export class IngestError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown
  ) {
    super(message);
    this.name = 'IngestError';
  }
}

/**
 * 内部: バッチの 1 項目です。
 * `upsert` は 1 法令 ingest に必要な前処理済データ、`status` は状態だけの更新（SPEC-EGOV-CLI-BULK-DOWNLOAD-031）です
 */
type PreparedItem =
  | { kind: 'upsert'; lawRow: LawRow; parsed: ParsedLaw }
  | { kind: 'status'; lawRevisionId: string };

/** laws テーブル 1 行分。INSERT 用に named parameter として使う */
interface LawRow {
  law_revision_id: string;
  law_id: string;
  law_type: string;
  law_num: string;
  law_title: string;
  law_title_kana: string | null;
  abbrev: string | null;
  category: string | null;
  /** 公布日を XML から作れないときは null（SPEC-EGOV-DB-SCHEMA-027） */
  promulgation_date: string | null;
  amendment_promulgate_date: string | null;
  amendment_enforcement_date: string | null;
  amendment_scheduled_enforcement_date: string | null;
  current_revision_status: 'CurrentEnforced' | 'UnEnforced' | 'PreviousEnforced' | 'Repeal';
  repeal_status: 'None' | 'Repeal' | 'LossOfEffectiveness' | 'Expire';
  repeal_date: string | null;
  remain_in_force: 0 | 1;
  amendment_type: string | null;
  updated: string;
  fetched_at: string;
  content_hash: string;
}

/** CSV row + parsed XML から laws テーブル row を構築 */
function buildLawRow(args: {
  csvRow: AllLawListRow;
  parsed: ParsedLaw;
  contentHash: string;
  nowIso: string;
}): LawRow {
  const { csvRow, parsed, contentHash, nowIso } = args;
  // 作れないときは NULL（v0.18.x までは実在しない 0001-01-01 を入れていた。#59）
  const promulgation_date = buildPromulgationDate(parsed);
  const amendment_enforcement_date = formatYyyymmddToIso(csvRow.enforcement_date);

  return {
    law_revision_id: csvRow.law_revision_id,
    law_id: csvRow.law_id,
    law_type: parsed.law_type || guessLawTypeFromLabel(csvRow.law_type_label),
    law_num: parsed.law_num,
    law_title: parsed.law_title,
    law_title_kana: parsed.law_title_kana,
    abbrev: parsed.abbrev,
    category: null, // CSV にカテゴリ列はないため Phase 2-13 の API enrichment で埋める
    promulgation_date,
    amendment_promulgate_date: null, // 和暦テキストのみで ISO 化困難 → 後で API 拡張
    amendment_enforcement_date,
    amendment_scheduled_enforcement_date: null,
    current_revision_status: csvRow.unenforced ? 'UnEnforced' : 'CurrentEnforced',
    repeal_status: 'None',
    repeal_date: null,
    remain_in_force: 0,
    amendment_type: null,
    updated: nowIso,
    fetched_at: nowIso,
    content_hash: contentHash,
  };
}

/** XML 属性 (Era + Year + PromulgateMonth + PromulgateDay) → ISO date */
function buildPromulgationDate(parsed: ParsedLaw): string | null {
  if (!parsed.era || !parsed.year || !parsed.promulgate_month || !parsed.promulgate_day) {
    return null;
  }
  const offset = ERA_OFFSETS[parsed.era];
  if (offset == null) return null;
  const eraYear = parseInt(parsed.year, 10);
  if (!Number.isFinite(eraYear) || eraYear < 1) return null;
  const gregorianYear = offset + eraYear;
  const m = parsed.promulgate_month.padStart(2, '0');
  const d = parsed.promulgate_day.padStart(2, '0');
  return `${gregorianYear}-${m}-${d}`;
}

/** YYYYMMDD → YYYY-MM-DD */
function formatYyyymmddToIso(yyyymmdd: string): string | null {
  if (!/^\d{8}$/.test(yyyymmdd)) return null;
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;
}

/** 和文ラベル (政令 / 法律 / 府省令 等) → API v2 LawType (CabinetOrder / Act / 等) */
function guessLawTypeFromLabel(label: string): string {
  const map: Record<string, string> = {
    法律: 'Act',
    政令: 'CabinetOrder',
    勅令: 'ImperialOrder',
    府省令: 'MinisterialOrdinance',
    規則: 'Rule',
    閣令: 'CabinetOrder',
    省令: 'MinisterialOrdinance',
  };
  return map[label] ?? 'Act'; // 不明時は Act にフォールバック
}

/** laws の行数 (差分 ingest 後の sync_state.total_laws 用) */
export function countLaws(db: DatabaseT.Database): number {
  return (db.prepare('SELECT count(*) AS c FROM laws').get() as { c: number }).c;
}

/**
 * 施行日が `lastSyncDate` より前（同じ日を含まない）なのに UnEnforced のままの版の数を返します。
 * 施行日の無い版は数えません。`--sync` と `--status` の `[WARN]` に使います
 * （SPEC-EGOV-CLI-SYNC-021・SPEC-EGOV-CLI-STATUS-012）。
 * 施行日の当日の差分は当日の 15 時ごろに作られるので、今日ではなく `last_sync_date` と比べます
 */
export function countOverdueUnenforced(db: DatabaseT.Database, lastSyncDate: string): number {
  return (
    db
      .prepare(
        `SELECT count(*) AS c FROM laws
         WHERE current_revision_status = 'UnEnforced' AND amendment_enforcement_date < ?`
      )
      .get(lastSyncDate) as { c: number }
  ).c;
}

/**
 * sync_state を upsert (single-row, id=1)。
 * `last_full_dl_at` に null を渡すと既存の値を保つ (差分 ingest 用)
 */
export function upsertSyncState(
  db: DatabaseT.Database,
  args: {
    last_sync_date: string;
    last_full_dl_at: string | null;
    total_laws: number;
    bulk_source: string;
  }
): void {
  const existing = db.prepare('SELECT last_full_dl_at FROM sync_state WHERE id = 1').get() as
    | { last_full_dl_at: string }
    | undefined;
  const last_full_dl_at = args.last_full_dl_at ?? existing?.last_full_dl_at ?? args.last_sync_date;

  db.prepare(
    `INSERT INTO sync_state (id, last_sync_date, last_full_dl_at, total_laws, bulk_source)
     VALUES (1, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       last_sync_date = excluded.last_sync_date,
       last_full_dl_at = excluded.last_full_dl_at,
       total_laws = excluded.total_laws,
       bulk_source = excluded.bulk_source`
  ).run(args.last_sync_date, last_full_dl_at, args.total_laws, args.bulk_source);
}

/** revisionId 完全一致で xmlEntries から reader を引く */
function findXmlReader(
  xmlEntries: Map<string, () => Promise<Buffer>>,
  revisionId: string
): (() => Promise<Buffer>) | undefined {
  // ファイル名は `{revisionId}.xml` 形式
  const expected = `${revisionId}.xml`;
  return xmlEntries.get(expected);
}

/** path から basename を取り出す (\\ / 両対応) */
function baseName(p: string): string {
  const n = p.replace(/\\/g, '/');
  const idx = n.lastIndexOf('/');
  return idx >= 0 ? n.slice(idx + 1) : n;
}

/** null 許容列向けの normalizeJpText (null はそのまま) */
function normalizeNullable(v: string | null): string | null {
  return v == null ? null : normalizeJpText(v);
}

/** XML 本体 + INGEST_VERSION の content_hash (パーサー変更で再 ingest を強制できる) */
export function contentHashOf(xml: Buffer): string {
  return createHash('sha256').update(xml).update(`\n#ingest_v${INGEST_VERSION}`).digest('hex');
}

/** ISO 8601 timestamp → その時刻の日本時間の日付 (YYYY-MM-DD)。解釈できなければ先頭 10 文字 */
function jstDateOf(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso.slice(0, 10);
  return new Date(ms + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// CSV_PATTERN は将来的に多 csv 検出が必要な場合に使う。現時点では不使用だが
// API/将来拡張のための remnant として保持する (lint 回避のため明示的に void)
void CSV_PATTERN;
