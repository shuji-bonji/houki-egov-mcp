/**
 * CLI ハンドラ — Phase 2-6
 *
 * `houki-egov-mcp` バイナリを引数なしで起動すると MCP server として常駐するが、
 * 以下のフラグ付きで起動すると bulk DL / status を実行して exit する。
 *
 *   --bulk-download-everything       file_section=1 で全件 DL + DB ingest
 *   --sync                            sync_state.last_sync_date から今日までの差分を日ごとに DL + ingest
 *   --bulk-download-by-date YYYYMMDD file_section=3 で 1 日分の差分 DL + ingest (デバッグ用。同期の状態は変えない)
 *   --status                          sync_state + DB 件数 + freshness を表示
 *   --help / -h                       使い方
 *
 * 設計詳細: docs/PHASE2-DESIGN.md §4
 */

import { readdirSync, statSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  BULK_CONFIG,
  EGOV_BULK,
  findInvalidNumericEnv,
  HTTP_CONFIG,
  PACKAGE_INFO,
} from '../config.js';
import {
  closeDb,
  type DbLocation,
  type DbLocationSetting,
  type DbState,
  dbStateErrorMessage,
  guideCommand,
  inspectDb,
  openDbForFullIngest,
  openUsableDb,
  resolveDbLocation,
} from '../db/index.js';
import {
  countOverdueUnenforced,
  type IngestResult,
  ingestZip,
  readIngestInfo,
} from '../services/bulk/ingester.js';
import {
  createSqliteSyncStore,
  isNoDiffResponse,
  NO_DIFF_STATUSES,
  runSync,
  type SyncDayResult,
  type SyncResult,
} from '../services/bulk/sync.js';
import {
  BulkFetchError,
  type BulkHttpError,
  type BulkProgress,
  downloadFullZip,
  downloadIncrementalZip,
} from '../services/bulk/zip-fetcher.js';
import { openZipFile } from '../services/bulk/zip-reader.js';
import { SyncDateError, summarizeFreshness, syncCommandHint } from '../services/freshness.js';
import { logger } from '../utils/logger.js';

/** CLI ハンドラの戻り値 */
export interface CliResult {
  /** プロセス exit code */
  exitCode: number;
  /** どの command を処理したか (default = `'mcp-server'` で MCP fallback) */
  command: string;
}

/** 引数なし or 認識できないフラグなら MCP fallback として呼び出し元に委ねる */
const NOT_A_COMMAND = '__not_cli__';

/** 受け付けるフラグと、フラグの後に受け取る引数の数（SPEC-EGOV-CLI-ENTRY-009） */
const FLAG_ARITY: Record<string, number> = {
  '--help': 0,
  '-h': 0,
  '--version': 0,
  '-v': 0,
  '--bulk-download-everything': 0,
  '--sync': 0,
  '--bulk-download-incremental': 0,
  '--bulk-download-by-date': 1,
  '--status': 0,
};

/**
 * CLI を実行する。CLI コマンドにマッチしなかった場合は `'__not_cli__'` を返し、
 * 呼び出し側 (index.ts) が MCP server 起動にフォールバックする。
 */
export async function runCli(argv: string[]): Promise<CliResult> {
  // argv は process.argv をそのまま受ける想定 (argv[0] = node, argv[1] = script)
  const args = argv.slice(2);

  if (args.length === 0) {
    // MCP サーバーは不正な数値の環境変数に既定値を使い、警告を出して起動を続ける（SPEC-EGOV-CLI-ENTRY-011）。
    // 既定値への置き換えは config.ts の読み込み時に済んでいる
    for (const v of findInvalidNumericEnv()) {
      logger.warn(
        'server',
        `警告: ${v.name} は 1 以上の整数で指定してください: ${v.value}（既定値 ${v.defaultValue} を使います）`
      );
    }
    return { exitCode: 0, command: NOT_A_COMMAND };
  }

  const cmd = args[0] as string;

  // - で始まらない最初の引数は MCP サーバーとして起動せずにエラー（SPEC-EGOV-CLI-ENTRY-008）
  if (!cmd.startsWith('-')) {
    console.error(`ERROR: 未知の引数: ${cmd}`);
    printHelp();
    return { exitCode: 2, command: 'unknown' };
  }

  const arity = FLAG_ARITY[cmd];
  if (arity === undefined) {
    // 認識できないフラグ — MCP server に委ねる前にエラー (誤入力検知。SPEC-EGOV-CLI-ENTRY-004)
    console.error(`ERROR: 未知のフラグ: ${cmd}`);
    printHelp();
    return { exitCode: 2, command: 'unknown' };
  }

  // 値の検査は余分な引数の検査より先（SPEC-EGOV-CLI-ENTRY-009）
  if (cmd === '--bulk-download-by-date') {
    const date = args[1];
    if (!date || !/^\d{8}$/.test(date)) {
      console.error(
        'ERROR: --bulk-download-by-date は YYYYMMDD 形式の日付を必要とします (例: 20260507)'
      );
      return { exitCode: 2, command: 'bulk-download-by-date' };
    }
  }

  // フラグが受け取る数より後の引数は、何もせずにエラー（SPEC-EGOV-CLI-ENTRY-009）
  const extra = args[1 + arity];
  if (extra !== undefined) {
    console.error(`ERROR: 余分な引数: ${extra}`);
    printHelp();
    return { exitCode: 2, command: 'unknown' };
  }

  if (cmd === '--help' || cmd === '-h') {
    printHelp();
    return { exitCode: 0, command: 'help' };
  }

  if (cmd === '--version' || cmd === '-v') {
    console.log(`${PACKAGE_INFO.name} v${PACKAGE_INFO.version}`);
    return { exitCode: 0, command: 'version' };
  }

  // 取り込み・同期・状態の表示は、DB を開く前・e-Gov に接続する前に数値の環境変数を確かめる。
  // そのコマンドが使わない変数も 3 つとも確かめ、不正なら最初の 1 つだけを出す（SPEC-EGOV-CLI-ENTRY-010）
  const invalid = findInvalidNumericEnv()[0];
  if (invalid) {
    console.error(`ERROR: ${invalid.name} は 1 以上の整数で指定してください: ${invalid.value}`);
    return { exitCode: 2, command: 'invalid-env' };
  }

  if (cmd === '--bulk-download-everything') {
    return await runBulkDownloadEverything();
  }

  // --bulk-download-incremental は PHASE2-DESIGN.md で予定していた名前。同じ動作
  if (cmd === '--sync' || cmd === '--bulk-download-incremental') {
    return await runSyncCommand();
  }

  if (cmd === '--bulk-download-by-date') {
    return await runBulkDownloadByDate(args[1] as string);
  }

  return await runStatus();
}

/** `runCli` の結果が MCP fallback を意味するかを判定 */
export function shouldFallbackToMcp(result: CliResult): boolean {
  return result.command === NOT_A_COMMAND;
}

/**
 * DB を作らない入口（--sync・--bulk-download-by-date）で、版が今の版でない・開けない DB のエラーを出す。
 * 出したら true（呼び出し側は exit 1）。ファイルが無い・版の記録が無いときは出さずに false
 */
function reportUnusableDb(state: DbState, location: DbLocation): boolean {
  if (state.kind === 'error') {
    console.error(`[ERROR] DB を開けません: ${state.message}`);
    return true;
  }
  const msg = dbStateErrorMessage(state, location.path, location);
  if (msg) {
    console.error(msg);
    return true;
  }
  return false;
}

/** e-Gov の一括ダウンロードのページに届くことを確かめる（SPEC-EGOV-CLI-SYNC-004・SPEC-EGOV-CLI-BULK-DOWNLOAD-028） */
async function checkEgovReachable(): Promise<void> {
  const res = await fetch(EGOV_BULK.indexUrl, {
    method: 'HEAD',
    headers: { 'User-Agent': HTTP_CONFIG.userAgent },
  });
  if (!res.ok) {
    throw new BulkFetchError(
      `e-Gov に接続できません (HTTP ${res.status} from ${EGOV_BULK.indexUrl})`
    );
  }
}

/** 全件 bulk DL + ingest */
async function runBulkDownloadEverything(): Promise<CliResult> {
  const command = 'bulk-download-everything';
  const tmpDir = await mkdtemp(join(tmpdir(), 'houki-egov-bulk-'));
  const zipPath = join(tmpDir, 'all_xml.zip');
  const location = resolveDbLocation();
  const dbPath = location.path;
  const startedAt = Date.now();

  console.error(`[bulk-download-everything] 全件 zip を取得します`);
  console.error(`  保存先 zip: ${zipPath}`);
  console.error(`  DB:         ${dbPath}`);

  try {
    // 0) 取得の前に DB の状態を確かめる（SPEC-EGOV-CLI-BULK-DOWNLOAD-029）。
    //    新しい版・読めない版・開けない DB は取得せずに止める。古い版は取得に成功した後で作り直す
    const state = inspectDb(dbPath);
    if (state.kind === 'error') {
      console.error(`[ERROR] DB を開けません: ${state.message}`);
      return { exitCode: 1, command };
    }
    if (state.kind === 'new' || state.kind === 'unreadable') {
      console.error(dbStateErrorMessage(state, dbPath, location));
      return { exitCode: 1, command };
    }
    if (state.kind === 'old') {
      console.error(
        `  DB の版 (${state.version}) が古いため、取得の後で作り直します（取り込んだ中身は消えます）`
      );
    }

    // 1) Download。同期の状態の基準は取得を始めた時刻（SPEC-EGOV-CLI-BULK-DOWNLOAD-017）
    const fetchStartedIso = new Date().toISOString();
    console.error(`[1/2] zip ダウンロード中...`);
    const dl = await downloadFullZip({
      dest: zipPath,
      onProgress: (p) => printProgress(p, 'DL'),
    });
    console.error(
      `\n  DL 完了: ${formatBytes(dl.bytes)} / ${formatDuration(dl.durationMs)} / attempts=${dl.attempts}`
    );

    // 2) Ingest。DB を作る・作り直すのはここだけ（SPEC-EGOV-DB-SCHEMA-025）
    console.error(`[2/2] DB に ingest 中...`);
    const db = openDbForFullIngest(dbPath);
    let result: IngestResult;
    try {
      const zip = await openZipFile(zipPath);
      result = await ingestZip({
        db,
        zip,
        source: 'all_xml',
        // 全件の CSV に無い未施行の版を前の版にする（SPEC-EGOV-CLI-BULK-DOWNLOAD-033）
        fullSnapshot: true,
        syncBaseIso: fetchStartedIso,
        onProgress: (p) =>
          process.stderr.write(
            `\r  ingest: ${p.processed.toString().padStart(6)} / ${p.total} laws`
          ),
      });
    } finally {
      closeDb(db);
    }
    console.error('');
    console.error(`  ingest 完了: ${formatIngestResult(result)}`);
    printStatusChanged(result.status_changed);

    const totalMs = Date.now() - startedAt;
    console.error(`[完了] 全体 ${formatDuration(totalMs)}`);
    return { exitCode: 0, command };
  } catch (err) {
    console.error(`[ERROR] ${(err as Error).message ?? err}`);
    return { exitCode: 1, command };
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/** 単日差分 bulk DL + ingest (デバッグ用)。同期の状態は変えない（SPEC-EGOV-CLI-BULK-DOWNLOAD-018） */
async function runBulkDownloadByDate(yyyymmdd: string): Promise<CliResult> {
  const command = 'bulk-download-by-date';
  const tmpDir = await mkdtemp(join(tmpdir(), 'houki-egov-diff-'));
  const zipPath = join(tmpDir, `R${yyyymmdd.slice(2)}.zip`);
  const location = resolveDbLocation();
  const dbPath = location.path;

  console.error(`[bulk-download-by-date] update_date=${yyyymmdd} の差分 zip を取得します`);
  console.error(`  保存先 zip: ${zipPath}`);
  console.error(`  DB:         ${dbPath}`);

  try {
    // 版が今の版の DB にだけ取り込む。DB を作らず、作り直さない（SPEC-EGOV-CLI-BULK-DOWNLOAD-030）
    const { state, db } = openUsableDb(dbPath);
    if (!db) {
      if (!reportUnusableDb(state, location)) {
        console.error(
          `[ERROR] DB がまだありません。先に ${guideCommand('--bulk-download-everything', location)} を実行してください`
        );
      }
      return { exitCode: 1, command };
    }

    try {
      // e-Gov に届くことを確かめてから取得する。届くなら 404・500 は「差分なし」（SPEC-EGOV-CLI-BULK-DOWNLOAD-028）
      await checkEgovReachable();

      console.error(`[1/2] 差分 zip ダウンロード中...`);
      let dl: Awaited<ReturnType<typeof downloadIncrementalZip>>;
      try {
        dl = await downloadIncrementalZip(yyyymmdd, {
          dest: zipPath,
          // 差分は数 MB なので expectedBytes を小さく
          expectedBytes: 5_000_000,
          noRetryStatuses: NO_DIFF_STATUSES,
          onProgress: (p) => printProgress(p, 'DL'),
        });
      } catch (err) {
        if (isNoDiffResponse(err)) {
          console.error(`  差分なし (HTTP ${(err as BulkHttpError).status})`);
          return { exitCode: 0, command };
        }
        throw err;
      }
      console.error(`\n  DL 完了: ${formatBytes(dl.bytes)} / ${formatDuration(dl.durationMs)}`);

      console.error(`[2/2] DB に ingest 中...`);
      const zip = await openZipFile(zipPath);
      const result = await ingestZip({
        db,
        zip,
        source: 'incremental',
        updateSyncState: false,
      });
      console.error(`  ingest 完了: ${formatIngestResult(result)}`);
      printStatusChanged(result.status_changed);
      return { exitCode: 0, command };
    } finally {
      closeDb(db);
    }
  } catch (err) {
    console.error(`[ERROR] ${(err as Error).message ?? err}`);
    return { exitCode: 1, command };
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * 差分同期: last_sync_date 〜 今日 (JST) の差分 zip を日ごとに DL + ingest。
 * 計画と進行は services/bulk/sync.ts が持ち、ここは実 DL / ingest と表示だけ
 */
async function runSyncCommand(): Promise<CliResult> {
  const command = 'sync';
  const location = resolveDbLocation();
  const dbPath = location.path;

  console.error(`[sync] 差分同期`);
  console.error(`  DB: ${dbPath}`);

  // 版が今の版の DB にだけ書き込む。DB を作らない（SPEC-EGOV-CLI-SYNC-009・019）
  const { state, db } = openUsableDb(dbPath);
  if (!db) {
    if (!reportUnusableDb(state, location)) printSyncResult(NO_STATE_RESULT, location);
    return { exitCode: 1, command };
  }

  const tmpDir = await mkdtemp(join(tmpdir(), 'houki-egov-sync-'));
  try {
    const store = createSqliteSyncStore(db);
    const result = await runSync({
      store,
      limitDays: BULK_CONFIG.incrementalLimitDays,
      checkReachable: checkEgovReachable,
      downloadDay: async (yyyymmdd) => {
        const zipPath = join(tmpDir, `R${yyyymmdd.slice(2)}.zip`);
        const dl = await downloadIncrementalZip(yyyymmdd, {
          dest: zipPath,
          expectedBytes: 5_000_000,
          // 差分の無い日は 1 回目の応答で「差分なし」にする（SPEC-EGOV-CLI-SYNC-005）
          noRetryStatuses: NO_DIFF_STATUSES,
        });
        return { zipPath, bytes: dl.bytes };
      },
      ingestDay: async (zipPath) => {
        const zip = await openZipFile(zipPath);
        return ingestZip({ db, zip, source: 'incremental', updateSyncState: false });
      },
      cleanupDay: (zipPath) => rm(zipPath, { force: true }),
      onDay: (r, i, total) => console.error(`  [${i + 1}/${total}] ${formatSyncDay(r)}`),
    });
    return {
      exitCode: printSyncResult(result, location, (date) => countOverdueUnenforced(db, date)),
      command,
    };
  } catch (err) {
    console.error(`[ERROR] ${(err as Error).message ?? err}`);
    return { exitCode: 1, command };
  } finally {
    closeDb(db);
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/** DB が無い・版の記録が無いときの同期の結果（同期の状態が無いときと同じ文を出す） */
const NO_STATE_RESULT: SyncResult = {
  plan: { kind: 'no-state' },
  days: [],
  lastSyncDate: null,
  durationMs: 0,
};

/**
 * 同期結果を表示し、exit code を返します。
 * countOverdue があれば、すべての日を確認済みにして終わったときに、施行日を過ぎた未施行の版を数えて
 * `[WARN]` を出します（SPEC-EGOV-CLI-SYNC-021）。`[WARN]` のコマンドは location で組み立てます
 */
function printSyncResult(
  r: SyncResult,
  location: DbLocation,
  countOverdue?: (lastSyncDate: string) => number
): number {
  const { plan } = r;
  if (plan.kind === 'no-state') {
    console.error(
      `[sync] まだ全件取り込みが行われていません。先に --bulk-download-everything を実行してください`
    );
    return 1;
  }
  if (plan.kind === 'full-required') {
    console.error(
      `[sync] last_sync_date ${plan.lastSyncDate} から ${plan.daysSince} 日空いています。日次差分の公開範囲 (${plan.limitDays} 日) を超えているので、--bulk-download-everything を実行してください`
    );
    return 1;
  }

  const ingested = r.days.filter((d) => d.status === 'ingested');
  const empty = r.days.filter((d) => d.status === 'empty');
  const upserted = ingested.reduce((n, d) => n + (d.ingest?.upserted ?? 0), 0);
  const unchanged = ingested.reduce((n, d) => n + (d.ingest?.unchanged ?? 0), 0);
  const failedLaws = ingested.reduce((n, d) => n + (d.ingest?.failed ?? 0), 0);
  const statusChanged = ingested.reduce((n, d) => n + (d.ingest?.status_changed ?? 0), 0);

  if (r.failed) {
    console.error(`[ERROR] ${r.failed.date}: ${r.failed.message}`);
    if (r.days.length > 0) {
      console.error(
        `  ${r.lastSyncDate} までを last_sync_date に記録しました (${r.days.length} 日分を確認、${upserted} 件 upsert)。再実行すると続きから同期します`
      );
    } else {
      console.error(`  last_sync_date は ${r.lastSyncDate} のままです`);
    }
    return 1;
  }

  const parts = [`${r.days.length} 日分を確認 (${plan.from} 〜 ${plan.to})`];
  if (upserted > 0) {
    parts.push(`${ingested.length} 日に差分あり: ${upserted} 件 upsert, ${unchanged} 件 unchanged`);
  } else if (unchanged > 0) {
    parts.push(`新たに取り込んだ法令はありません (確認した ${unchanged} 件はすべて取り込み済み)`);
  } else {
    parts.push('新たに取り込んだ法令はありません');
  }
  if (empty.length > 0) parts.push(`${empty.length} 日は差分なし`);
  if (failedLaws > 0) parts.push(`${failedLaws} 件は XML を読めず skip`);
  console.error(`[完了] ${parts.join('、')}。全体 ${formatDuration(r.durationMs)}`);
  console.error(`  last_sync_date: ${r.lastSyncDate}`);
  printStatusChanged(statusChanged);
  if (countOverdue && r.lastSyncDate) {
    const overdue = countOverdue(r.lastSyncDate);
    if (overdue > 0) console.error(overdueWarning(r.lastSyncDate, overdue, location));
  }
  return 0;
}

/**
 * 状態だけを書き換えた版があれば 1 行出します（SPEC-EGOV-CLI-BULK-DOWNLOAD-032・SPEC-EGOV-CLI-SYNC-020）。
 * 0 なら出しません
 */
function printStatusChanged(n: number): void {
  if (n > 0) {
    console.error(
      `  状態の更新: ${n} 件 (条の本文はそのまま、未施行 (UnEnforced) だった版の状態だけを書き換え)`
    );
  }
}

/**
 * 施行日を過ぎても未施行のままの版の警告の文（SPEC-EGOV-CLI-SYNC-021・SPEC-EGOV-CLI-STATUS-012）。
 * コマンドは案内のコマンドの形（SPEC-EGOV-DB-SCHEMA-029）
 */
function overdueWarning(lastSyncDate: string, n: number, location: DbLocation): string {
  return `[WARN] 施行日が last_sync_date (${lastSyncDate}) より前なのに未施行 (UnEnforced) のままの版が ${n} 件あります。${guideCommand('--bulk-download-everything', location)} を 1 回実行すると直ります（全件の zip 約 290 MB を取得します。条の本文は入れ直しません）`;
}

/**
 * 取り込みの版の記録が無いか古い DB の警告の文（SPEC-EGOV-CLI-STATUS-015）。
 * 「版」の語と版の数字は入れない。コマンドは案内のコマンドの形（SPEC-EGOV-DB-SCHEMA-029）
 */
function reingestWarning(location: DbLocation): string {
  return `[WARN] この DB は、houki-egov-mcp を更新する前に取り込んだものです。検索に出ない部分があることがあります。${guideCommand('--bulk-download-everything', location)} を 1 回実行すると取り込み直します（全件の zip 約 290 MB を取得します）`;
}

/** `--status` の 3 行目の値（SPEC-EGOV-CLI-STATUS-013） */
function settingLabel(setting: DbLocationSetting): string {
  if (setting === '既定') return setting;
  return `${setting}（MCP クライアントから起動したサーバーは、シェルの環境変数を受け継がないことがあります）`;
}

/** 実行した環境の時刻の YYYY-MM-DD HH:MM */
function formatLocalMinute(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * DB と同じフォルダーにある、名前が laws で始まり .db で終わる普通のファイル（DB のファイルそのものを除く）の
 * [WARN] の行（SPEC-EGOV-CLI-STATUS-014）。無ければ null。
 * 見つけたファイルは開かない。フォルダーが無い・読めないときは null
 */
function otherDbFilesWarning(dbAbsolutePath: string): string | null {
  const dir = dirname(dbAbsolutePath);
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return null;
  }
  const found: string[] = [];
  for (const name of names.sort()) {
    if (!name.startsWith('laws') || !name.endsWith('.db')) continue;
    const path = join(dir, name);
    if (path === dbAbsolutePath) continue;
    let st: ReturnType<typeof statSync>;
    try {
      st = statSync(path);
    } catch {
      continue;
    }
    if (!st.isFile()) continue;
    found.push(`${name} (${formatBytes(st.size)}, ${formatLocalMinute(st.mtime)})`);
  }
  if (found.length === 0) return null;
  return `[WARN] 同じフォルダーに、この DB のほかに laws*.db のファイルがあります: ${found.join(', ')}。MCP サーバーと CLI が別のファイルを開いていないか確かめてください`;
}

function formatSyncDay(d: SyncDayResult): string {
  if (d.status === 'empty' || !d.ingest) return `${d.date}: 差分なし`;
  const size = d.bytes === undefined ? '' : `${formatBytes(d.bytes)}, `;
  return `${d.date}: ${formatIngestCounts(d.ingest)} (${size}${formatDuration(d.durationMs)})`;
}

/** sync_state + 件数 + freshness をターミナルに表示 */
async function runStatus(): Promise<CliResult> {
  const location = resolveDbLocation();
  const dbPath = location.path;
  console.log(`[status] ${PACKAGE_INFO.name} v${PACKAGE_INFO.version}`);
  console.log(`  DB: ${dbPath}`);
  // DB の場所の設定と、同じフォルダーの別の DB は、DB の状態によらず出す（SPEC-EGOV-CLI-STATUS-013・014）
  console.log(`  DB の場所の設定: ${settingLabel(location.setting)}`);
  const others = otherDbFilesWarning(location.absolutePath);
  if (others) console.log(others);

  // 読むだけで開く。DB を作らず、作り直さない（SPEC-EGOV-CLI-STATUS-010・011）
  const { state, db } = openUsableDb(dbPath, { readonly: true });
  if (!db) {
    if (state.kind === 'missing' || state.kind === 'no-version') {
      console.log(
        `  (DB がまだありません — ${guideCommand('--bulk-download-everything', location)} で作ります)`
      );
      return { exitCode: 0, command: 'status' };
    }
    if (state.kind === 'error') {
      console.error(`[ERROR] DB を開けません: ${state.message}`);
    } else {
      console.error(dbStateErrorMessage(state, dbPath, location));
    }
    return { exitCode: 1, command: 'status' };
  }

  try {
    const counts = db
      .prepare('SELECT count(DISTINCT law_id) AS laws, count(*) AS revisions FROM laws')
      .get() as { laws: number; revisions: number };
    const articlesCount = (db.prepare('SELECT count(*) as c FROM articles').get() as { c: number })
      .c;
    // 区切りは環境の言語設定によらず `,`（#74）。法令の数と版の数を分けて出す（SPEC-EGOV-CLI-STATUS-005）
    console.log(
      `  laws:     ${counts.laws.toLocaleString('en-US')} (版: ${counts.revisions.toLocaleString('en-US')})`
    );
    console.log(`  articles: ${articlesCount.toLocaleString('en-US')}`);

    let fresh: ReturnType<typeof summarizeFreshness>;
    try {
      fresh = summarizeFreshness(db, syncCommandHint(location));
    } catch (err) {
      // 同期の記録の日付を解釈できないときは例外のまま終わらない（SPEC-EGOV-CLI-STATUS-009）
      if (!(err instanceof SyncDateError)) throw err;
      console.error(
        `[ERROR] 同期の記録を読めません: ${err.value}（${guideCommand('--bulk-download-everything', location)} で作り直してください）`
      );
      return { exitCode: 1, command: 'status' };
    }
    if (!fresh) {
      console.log(`  sync:     (まだ bulk DL されていません — --bulk-download-everything を実行)`);
    } else {
      console.log(`  sync:`);
      console.log(`    last_sync_date:  ${fresh.last_sync_date}`);
      console.log(`    last_full_dl_at: ${fresh.last_full_dl_at}`);
      console.log(`    days_since_sync: ${fresh.days_since_sync}`);
      console.log(`    staleness:       ${fresh.staleness}`);
      if (fresh.warning) {
        console.log(`  ⚠ ${fresh.warning}`);
      } else if (fresh.days_since_sync > 0) {
        console.log(`  差分を取り込むには --sync を実行してください`);
      }
      // 施行日を過ぎても未施行のままの版（SPEC-EGOV-CLI-STATUS-012）。標準出力に出す
      const overdue = countOverdueUnenforced(db, fresh.last_sync_date);
      if (overdue > 0) console.log(overdueWarning(fresh.last_sync_date, overdue, location));
    }
    // houki-egov-mcp を更新する前に取り込んだ DB（SPEC-EGOV-CLI-STATUS-015）。記録を読むだけで書き換えない
    if (counts.revisions > 0 && readIngestInfo(db).outdated) {
      console.log(reingestWarning(location));
    }
    return { exitCode: 0, command: 'status' };
  } finally {
    closeDb(db);
  }
}

/** ヘルプ */
function printHelp(): void {
  console.log(`${PACKAGE_INFO.name} v${PACKAGE_INFO.version}

USAGE:
  houki-egov-mcp                                 MCP server を起動 (default)
  houki-egov-mcp --bulk-download-everything      全件 zip (約 290 MB) を DL + DB に ingest。初回と、
                                                  最終同期から HOUKI_EGOV_INCREMENTAL_LIMIT_DAYS
                                                  (既定 90) 日を超えたとき。DB を作る・版の古い DB を
                                                  作り直すのはこのコマンドだけ
  houki-egov-mcp --sync                           最終同期日から今日までの日次差分を DL + ingest。
                                                  ふだんの更新はこのコマンド。
                                                  差分が無い日は飛ばし、途中で失敗しても
                                                  成功した日までを記録する
                                                  （--bulk-download-incremental も同じです）
  houki-egov-mcp --bulk-download-by-date YYYYMMDD  単日差分を DL + ingest (デバッグ用)。
                                                  同期の状態 (last_sync_date) は変えない
  houki-egov-mcp --status                         同期状態と DB 件数を表示
  houki-egov-mcp --version, -v                    バージョン表示
  houki-egov-mcp --help                           この使い方を表示

  グローバルにインストールしていないときは、どのフォルダーからでも
  npx -y @shuji-bonji/houki-egov-mcp@latest <フラグ> の形で実行する
  (npx houki-egov-mcp は npm にその名前のパッケージが無いので 404)

ENVIRONMENT:
  HOUKI_EGOV_DB_PATH=/path/to/laws.db
                                    DB ファイルのパス (フォルダーではなくファイル名まで)。
                                    MCP サーバーの設定にも同じ値を入れる。JSON の env では
                                    ~ が展開されないので絶対パスで書く
                                    (default: \${XDG_CACHE_HOME:-~/.cache}/houki-egov-mcp/laws.db)
                                    plugin は env を持たないので既定の laws.db を開く。
                                    この変数を付けずに実行した CLI は、plugin と同じ
                                    laws.db を作る・更新する
  HOUKI_EGOV_BULK_RETRY=3           bulk DL 失敗時に試す回数 (1 以上の整数。既定 3)
  HOUKI_EGOV_INCREMENTAL_LIMIT_DAYS=90
                                    --sync が差分で追える最大日数 (超えたら全件取り込みを促す)
                                    (1 以上の整数。既定 90)
  HOUKI_EGOV_CONCURRENCY=4          e-Gov 法令 API への同時リクエスト数の上限 (1 以上の整数。既定 4)
                                    数値の 3 つは、不正な値のとき CLI は終了コード 2、
                                    MCP サーバーは警告を出して既定値を使います
  HOUKI_EGOV_FILES_DIR=/path        get_attachment / get_law_file の save: true の保存先
                                     (default: \${XDG_CACHE_HOME:-~/.cache}/houki-egov-mcp/files)

DOCS:
  https://github.com/shuji-bonji/houki-egov-mcp#readme
                                    使い方と各ツールの説明
  https://github.com/shuji-bonji/houki-egov-mcp/blob/main/docs/PHASE2-DESIGN.md
                                    ローカル DB の設計
`);
}

/** progress を 1 行に上書き表示 */
function printProgress(p: BulkProgress, prefix: string): void {
  const pct = (p.ratio * 100).toFixed(1).padStart(5);
  process.stderr.write(
    `\r  ${prefix}: ${formatBytes(p.bytesDownloaded)} / ~${formatBytes(p.totalEstimated)} (${pct}%)`
  );
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const m = Math.floor(ms / 60_000);
  const s = Math.round((ms % 60_000) / 1000);
  return `${m}m${s}s`;
}

function formatIngestResult(r: IngestResult): string {
  return `${formatIngestCounts(r)} (${formatDuration(r.durationMs)})`;
}

function formatIngestCounts(r: IngestResult): string {
  const parts: string[] = [`${r.upserted} 件 upsert`];
  if (r.unchanged > 0) parts.push(`${r.unchanged} 件 unchanged`);
  if (r.failed > 0) parts.push(`${r.failed} 件 failed`);
  return parts.join(', ');
}
