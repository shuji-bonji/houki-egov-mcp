/**
 * 差分 20261214-ingest-preamble-appendix の受入テスト: cli_bulk_download
 *
 * 期待値の正本は specs/changes/20261214-ingest-preamble-appendix/specs/cli_bulk_download/spec.md。
 * - ADDED: SPEC-EGOV-CLI-BULK-DOWNLOAD-036（前文）・037（附則の別表・様式・付録）・038（別記の書式と付録）・
 *   039（全件の取り込みの後に取り込みの版を記録する）
 *
 * 036〜038 は、説明用の XML（src/test-helpers/ingest-preamble-appendix-fixture.ts）を全件の zip にして
 * --bulk-download-everything で取り込み、articles の行の番号・見出し・本文を確かめる。
 * 行の並び（ord）は確かめない（XML と違う並びになる件は houki-egov-mcp #134 で、この差分の「できないこと」）。
 * e-Gov には問い合わせない（fetch を差し替える）。
 */

import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildZip,
  CSV_NODAY,
  CSV_YOKIN,
  captureOutput,
  csvText,
  REV_NODAY,
  REV_YOKIN,
  runCliWith,
  setupEnv,
  stubEgov,
  type TestEnv,
  withDb,
  XML_NODAY,
  XML_YOKIN,
  xmlEntry,
  zipOf,
} from '../../test-helpers/cli-db-harness.js';
import {
  CONSTITUTION_LAW_ID,
  CURRENT_INGEST_VERSION,
  fullZip,
  ingestVersionOf,
  PREAMBLE_PARAGRAPHS,
  REV_CONSTITUTION,
  REV_SHINRIN,
  REV_SHINRINZEI,
  REV_UNYU,
  SHINRIN_APPDX1_FORMULA,
  SHINRIN_APPDX2_FORMULA,
  SHINRIN_FORMAT_TEXT,
  SHINRIN_STYLE_TEXT,
  SHINRIN_TABLE_TEXT,
  SHINRINZEI_FORMAT3_TEXT,
  SUPPL1_APPENDIX1_BODY,
  SUPPL2_APPENDIX1_BODY,
  SUPPL2_INTRO_SENTENCE,
  SUPPL3_APPDX_TEXT,
  SUPPL3_STYLE1_TEXT,
  SUPPL3_TABLE1_TEXT,
  SUPPL3_TABLE2_TEXT,
  seedLawsDb,
  setIngestVersion,
} from '../../test-helpers/ingest-preamble-appendix-fixture.js';

interface Row {
  article_num: string;
  caption: string | null;
  chapter_path: string | null;
  body_raw: string;
}

let env: TestEnv;
let dbPath: string;

beforeEach(() => {
  env = setupEnv('td-ingest-preamble-bulk-');
  captureOutput();
  dbPath = join(env.root, 'db', 'laws.db');
  process.env.HOUKI_EGOV_DB_PATH = dbPath;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
  env.restore();
});

async function bulkEverything(zip: Buffer = fullZip()): Promise<number> {
  stubEgov({ full: zip });
  const r = await runCliWith(['--bulk-download-everything']);
  vi.unstubAllGlobals();
  return r.exitCode;
}

/** その版の articles の行（article_num の順） */
function rowsOf(rev: string): Row[] {
  return withDb(
    dbPath,
    (db) =>
      db
        .prepare(
          `SELECT article_num, caption, chapter_path, body_raw FROM articles
           WHERE law_revision_id = ? ORDER BY article_num`
        )
        .all(rev) as Row[]
  );
}

function rowOf(rev: string, articleNum: string): Row | undefined {
  return rowsOf(rev).find((r) => r.article_num === articleNum);
}

function numsOf(rev: string): string[] {
  return rowsOf(rev)
    .map((r) => r.article_num)
    .sort();
}

/** 索引（articles_fts）から語で引いて、当たった行の article_num を返す */
function ftsNums(rev: string, keyword: string): string[] {
  return withDb(dbPath, (db) =>
    (
      db
        .prepare(
          `SELECT a.article_num FROM articles_fts f JOIN articles a ON a.id = f.rowid
           WHERE articles_fts MATCH ? AND a.law_revision_id = ?`
        )
        .all(`"${keyword}"`, rev) as Array<{ article_num: string }>
    ).map((r) => r.article_num)
  );
}

describe('SPEC-EGOV-CLI-BULK-DOWNLOAD-036 前文', () => {
  beforeEach(async () => {
    expect(await bulkEverything()).toBe(0);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-036 前文は article_num Preamble・caption NULL・chapter_path 前文の 1 行で、本文は段落を改行でつないだもの', () => {
    const preambles = rowsOf(REV_CONSTITUTION).filter((r) => r.article_num === 'Preamble');
    expect(preambles).toEqual([
      {
        article_num: 'Preamble',
        caption: null,
        chapter_path: '前文',
        body_raw: PREAMBLE_PARAGRAPHS.join('\n'),
      },
    ]);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-036 前文の 1 段落目は「日本国民は、正当に選挙された国会における代表者を通じて行動し、」で始まる', () => {
    const row = rowOf(REV_CONSTITUTION, 'Preamble');
    expect(row?.body_raw.split('\n')).toHaveLength(4);
    expect(
      row?.body_raw.startsWith('日本国民は、正当に選挙された国会における代表者を通じて行動し、')
    ).toBe(true);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-036 前文の読みのルビは取り込まず、ルビの付く字は元の位置に置く（034 と同じ扱い）', () => {
    const row = rowOf(REV_CONSTITUTION, 'Preamble');
    expect(row?.body_raw).toContain('日本国民は、恒久の平和を念願する。');
    expect(row?.body_raw).not.toContain('こう');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-036 取り込んだ前文は全文検索の索引から語で引ける', () => {
    expect(ftsNums(REV_CONSTITUTION, '正当に選挙された国会における代表者')).toEqual(['Preamble']);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-036 前文の無い法令と、前文に字が無い法令では Preamble の行を作らない', () => {
    expect(numsOf(REV_YOKIN)).toEqual(['1', '2']);
    expect(numsOf(REV_SHINRINZEI)).not.toContain('Preamble');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-036 前文のある法令の本則の条は今までどおり取り込む', () => {
    expect(rowOf(REV_CONSTITUTION, '1')).toMatchObject({
      article_num: '1',
      chapter_path: '第一章　天皇',
      body_raw: '天皇は、日本国の象徴である。',
    });
    const lawIds = withDb(
      dbPath,
      (db) =>
        db
          .prepare('SELECT law_id FROM laws WHERE law_revision_id = ?')
          .all(REV_CONSTITUTION) as Array<{ law_id: string }>
    );
    expect(lawIds).toEqual([{ law_id: CONSTITUTION_LAW_ID }]);
  });
});

describe('SPEC-EGOV-CLI-BULK-DOWNLOAD-037 附則の別表・様式・付録', () => {
  beforeEach(async () => {
    expect(await bulkEverything()).toBe(0);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-037 条 2 つと附則別表の附則は、Suppl1_1・Suppl1_2 と Suppl1_Appendix1 の 3 行', () => {
    const suppl1 = numsOf(REV_UNYU).filter((n) => n.startsWith('Suppl1_'));
    expect(suppl1).toEqual(['Suppl1_1', 'Suppl1_2', 'Suppl1_Appendix1']);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-037 附則別表の行は caption が題、chapter_path が附則の見出し、本文は関係する条の表記を先頭にしてセルを区切らずにつないだもの', () => {
    expect(rowOf(REV_UNYU, 'Suppl1_Appendix1')).toEqual({
      article_num: 'Suppl1_Appendix1',
      caption: '附則別表',
      chapter_path: '附　則',
      body_raw: SUPPL1_APPENDIX1_BODY,
    });
    expect(
      rowOf(REV_UNYU, 'Suppl1_Appendix1')?.body_raw.startsWith(
        '（附則第二条関係）交付年度の前々年度における営業用バス等の軽油使用量の総計の'
      )
    ).toBe(true);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-037 附則別表の中の語は全文検索の索引から引ける', () => {
    expect(ftsNums(REV_UNYU, '営業用バスの標準軽油使用量')).toEqual(['Suppl1_Appendix1']);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-037 条の無い附則に別表があるときは、Suppl2_intro の行と Suppl2_Appendix1 の行の両方を作る', () => {
    const suppl2 = numsOf(REV_UNYU).filter((n) => n.startsWith('Suppl2_'));
    expect(suppl2).toEqual(['Suppl2_Appendix1', 'Suppl2_intro']);
    expect(rowOf(REV_UNYU, 'Suppl2_intro')).toEqual({
      article_num: 'Suppl2_intro',
      caption: null,
      chapter_path: '附　則',
      body_raw: SUPPL2_INTRO_SENTENCE,
    });
    expect(rowOf(REV_UNYU, 'Suppl2_Appendix1')).toEqual({
      article_num: 'Suppl2_Appendix1',
      caption: '附則別表',
      chapter_path: '附　則',
      body_raw: SUPPL2_APPENDIX1_BODY,
    });
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-037 附則の中の番号は 別表 → 様式 → 付録 の順の通し番号で、XML で交互に並んでいてもこの順で数える', () => {
    const byNum = Object.fromEntries(
      rowsOf(REV_UNYU)
        .filter((r) => r.article_num.startsWith('Suppl3_Appendix'))
        .map((r) => [r.article_num, r.caption])
    );
    expect(byNum).toEqual({
      Suppl3_Appendix1: '附則別表第一',
      Suppl3_Appendix2: '附則別表第二',
      Suppl3_Appendix3: '附則第一号様式',
      // Suppl3_Appendix4 は題も本文も空の様式（行にしないが番号には数える）
      Suppl3_Appendix5: '附則第二号様式',
      Suppl3_Appendix6: '附則付録',
    });
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-037 別表・様式・付録の本文は題を除いた字で、図は字にしない', () => {
    expect(rowOf(REV_UNYU, 'Suppl3_Appendix1')?.body_raw).toBe(SUPPL3_TABLE1_TEXT);
    expect(rowOf(REV_UNYU, 'Suppl3_Appendix2')?.body_raw).toBe(SUPPL3_TABLE2_TEXT);
    expect(rowOf(REV_UNYU, 'Suppl3_Appendix3')?.body_raw).toBe(SUPPL3_STYLE1_TEXT);
    expect(rowOf(REV_UNYU, 'Suppl3_Appendix6')?.body_raw).toBe(SUPPL3_APPDX_TEXT);
    for (const r of rowsOf(REV_UNYU).filter((x) => x.article_num.startsWith('Suppl3_Appendix'))) {
      expect(r.chapter_path).toBe('附　則');
      expect(r.body_raw).not.toContain('pict');
    }
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-037 題だけの様式（図だけ）は本文が空文字の行になり、題も本文も空の様式は行にしない', () => {
    expect(rowOf(REV_UNYU, 'Suppl3_Appendix5')).toEqual({
      article_num: 'Suppl3_Appendix5',
      caption: '附則第二号様式',
      chapter_path: '附　則',
      body_raw: '',
    });
    expect(rowOf(REV_UNYU, 'Suppl3_Appendix4')).toBeUndefined();
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-037 附則の条の行は今までどおり（附則の別表を足しても番号と本文は変わらない）', () => {
    expect(rowOf(REV_UNYU, 'Suppl1_2')).toMatchObject({
      chapter_path: '附　則',
      body_raw: '交付金の額は、附則別表により算定する。',
    });
    expect(rowOf(REV_UNYU, 'Suppl3_1')?.body_raw).toBe(
      'この省令は、公布の日から施行する。第三の附則。'
    );
    expect(numsOf(REV_UNYU)).toEqual(
      [
        '1',
        'Suppl1_1',
        'Suppl1_2',
        'Suppl1_Appendix1',
        'Suppl2_intro',
        'Suppl2_Appendix1',
        'Suppl3_1',
        'Suppl3_Appendix1',
        'Suppl3_Appendix2',
        'Suppl3_Appendix3',
        'Suppl3_Appendix5',
        'Suppl3_Appendix6',
      ].sort()
    );
  });
});

describe('SPEC-EGOV-CLI-BULK-DOWNLOAD-038 別記の書式と付録', () => {
  beforeEach(async () => {
    expect(await bulkEverything()).toBe(0);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-038 書式と付録は、別表・様式の番号の続きに 書式 → 付録 の順で番号を振り、今までの別表・様式の番号は変わらない', () => {
    const byNum = Object.fromEntries(
      rowsOf(REV_SHINRIN)
        .filter((r) => r.article_num.startsWith('Appendix'))
        .map((r) => [r.article_num, r.caption])
    );
    expect(byNum).toEqual({
      Appendix1: '別表（第一条関係）',
      Appendix2: '様式第一',
      Appendix3: '別記書式',
      Appendix4: '付録第一',
      Appendix5: '付録第二',
    });
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-038 付録の行は caption と chapter_path が題、本文は関係する条の表記を先頭にした数式の字', () => {
    expect(rowOf(REV_SHINRIN, 'Appendix4')).toEqual({
      article_num: 'Appendix4',
      caption: '付録第一',
      chapter_path: '付録第一',
      body_raw: `（第二条関係）${SHINRIN_APPDX1_FORMULA}`,
    });
    expect(rowOf(REV_SHINRIN, 'Appendix5')).toEqual({
      article_num: 'Appendix5',
      caption: '付録第二',
      chapter_path: '付録第二',
      body_raw: SHINRIN_APPDX2_FORMULA,
    });
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-038 書式の行は caption と chapter_path が題で、本文は題を除いた字', () => {
    expect(rowOf(REV_SHINRIN, 'Appendix3')).toEqual({
      article_num: 'Appendix3',
      caption: '別記書式',
      chapter_path: '別記書式',
      body_raw: SHINRIN_FORMAT_TEXT,
    });
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-038 今までの別表と様式の行の中身は変わらない', () => {
    expect(rowOf(REV_SHINRIN, 'Appendix1')?.body_raw).toBe(SHINRIN_TABLE_TEXT);
    expect(rowOf(REV_SHINRIN, 'Appendix2')?.body_raw).toBe(SHINRIN_STYLE_TEXT);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-038 図だけの書式は題があれば本文が空文字の行になり、題も本文も空の書式は行にしないが番号には数える', () => {
    const appendixes = rowsOf(REV_SHINRINZEI).filter((r) => r.article_num.startsWith('Appendix'));
    expect(appendixes).toEqual([
      {
        article_num: 'Appendix1',
        caption: '別紙書式',
        chapter_path: '別紙書式',
        body_raw: '',
      },
      {
        article_num: 'Appendix3',
        caption: '別紙書式第三',
        chapter_path: '別紙書式第三',
        body_raw: SHINRINZEI_FORMAT3_TEXT,
      },
    ]);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-038 付録と書式の中の語は全文検索の索引から引ける', () => {
    // 索引の本文は全角の英数字を半角にそろえたもの（SPEC-EGOV-CLI-BULK-DOWNLOAD-013）
    expect(ftsNums(REV_SHINRIN, 'ΣCi')).toEqual(['Appendix5']);
    expect(ftsNums(REV_SHINRINZEI, '納付者の氏名')).toEqual(['Appendix3']);
  });
});

describe('SPEC-EGOV-CLI-BULK-DOWNLOAD-039 全件の取り込みの後の取り込みの版の記録', () => {
  /** 法令 1 件の zip */
  const ZIP_ONE = zipOf([CSV_YOKIN, REV_YOKIN, XML_YOKIN]);

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-039 --bulk-download-everything は、記録の無い DB（0.21.2 で作った DB）に取り込み終えると記録を今の取り込みの版（0.22.1 は 5）にする', async () => {
    await seedLawsDb(dbPath, null);
    expect(ingestVersionOf(dbPath)).toBeNull();
    expect(await bulkEverything(ZIP_ONE)).toBe(0);
    expect(ingestVersionOf(dbPath)).toBe(String(CURRENT_INGEST_VERSION));
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-039 DB の無い場所で --bulk-download-everything を実行しても、取り込み終えると記録は今の取り込みの版', async () => {
    expect(await bulkEverything(ZIP_ONE)).toBe(0);
    expect(ingestVersionOf(dbPath)).toBe(String(CURRENT_INGEST_VERSION));
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-039 記録が 3 の DB でも、取り込み終えると今の取り込みの版に書き換える', async () => {
    await seedLawsDb(dbPath, '3');
    expect(await bulkEverything(ZIP_ONE)).toBe(0);
    expect(ingestVersionOf(dbPath)).toBe(String(CURRENT_INGEST_VERSION));
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-039 全件が unchanged でも記録する', async () => {
    expect(await bulkEverything(ZIP_ONE)).toBe(0);
    setIngestVersion(dbPath, null);
    const before = withDb(
      dbPath,
      (db) =>
        db.prepare('SELECT fetched_at FROM laws WHERE law_revision_id = ?').get(REV_YOKIN) as {
          fetched_at: string;
        }
    );
    expect(await bulkEverything(ZIP_ONE)).toBe(0);
    const after = withDb(
      dbPath,
      (db) =>
        db.prepare('SELECT fetched_at FROM laws WHERE law_revision_id = ?').get(REV_YOKIN) as {
          fetched_at: string;
        }
    );
    // 2 回目は unchanged（SPEC-EGOV-CLI-BULK-DOWNLOAD-014。取得日時も前回のまま）
    expect(after.fetched_at).toBe(before.fetched_at);
    expect(ingestVersionOf(dbPath)).toBe(String(CURRENT_INGEST_VERSION));
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-039 failed が 1 件以上あっても記録する', async () => {
    const CSV_BROKEN =
      '法律,令和元年法律第九十九号,壊れた法,こわれたほう,,,,,,,,401AC0000000099,https://laws.e-gov.go.jp/law/401AC0000000099/20190101_000000000000000,';
    const REV_BROKEN = '401AC0000000099_20190101_000000000000000';
    const zip = buildZip([
      { name: 'all_law_list.csv', content: csvText([CSV_YOKIN, CSV_BROKEN]) },
      xmlEntry(REV_YOKIN, XML_YOKIN),
      xmlEntry(REV_BROKEN, '<Law><broken'),
    ]);
    expect(await bulkEverything(zip)).toBe(0);
    const laws = withDb(
      dbPath,
      (db) => (db.prepare('SELECT count(*) AS c FROM laws').get() as { c: number }).c
    );
    expect(laws).toBe(1);
    expect(ingestVersionOf(dbPath)).toBe(String(CURRENT_INGEST_VERSION));
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-039 zip の取得に失敗して取り込みが最後まで進まなかったときは記録しない', async () => {
    process.env.HOUKI_EGOV_BULK_RETRY = '1';
    await seedLawsDb(dbPath, null);
    stubEgov({ full: { status: 503, statusText: 'Service Unavailable' } });
    const r = await runCliWith(['--bulk-download-everything']);
    expect(r.exitCode).toBe(1);
    expect(ingestVersionOf(dbPath)).toBeNull();
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-039 zip に CSV が無く取り込みが失敗したとき（SPEC-EGOV-CLI-BULK-DOWNLOAD-010）は記録しない', async () => {
    await seedLawsDb(dbPath, '3');
    const zip = buildZip([xmlEntry(REV_YOKIN, XML_YOKIN)]);
    stubEgov({ full: zip });
    const r = await runCliWith(['--bulk-download-everything']);
    expect(r.exitCode).not.toBe(0);
    expect(ingestVersionOf(dbPath)).toBe('3');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-039 --sync は記録を作らない（記録の無い DB は無いまま）', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T03:00:00.000Z'));
    await seedLawsDb(dbPath, null, '2026-12-16');
    stubEgov({ head: 200, days: { '20261216': zipOf([CSV_NODAY, REV_NODAY, XML_NODAY]) } });
    expect((await runCliWith(['--sync'])).exitCode).toBe(0);
    const laws = withDb(
      dbPath,
      (db) => (db.prepare('SELECT count(*) AS c FROM laws').get() as { c: number }).c
    );
    expect(laws).toBe(2);
    expect(ingestVersionOf(dbPath)).toBeNull();
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-039 --sync は記録を書き換えない（3 のまま）', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T03:00:00.000Z'));
    await seedLawsDb(dbPath, '3', '2026-12-16');
    stubEgov({ head: 200, days: { '20261216': zipOf([CSV_NODAY, REV_NODAY, XML_NODAY]) } });
    expect((await runCliWith(['--sync'])).exitCode).toBe(0);
    expect(ingestVersionOf(dbPath)).toBe('3');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-039 --sync は記録が 4 の DB でも 4 のまま', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T03:00:00.000Z'));
    await seedLawsDb(dbPath, '4', '2026-12-16');
    stubEgov({ head: 200, days: { '20261216': zipOf([CSV_NODAY, REV_NODAY, XML_NODAY]) } });
    expect((await runCliWith(['--sync'])).exitCode).toBe(0);
    expect(ingestVersionOf(dbPath)).toBe('4');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-039 --bulk-download-by-date は記録を作らず、書き換えない', async () => {
    await seedLawsDb(dbPath, null);
    stubEgov({ head: 200, days: { '20260801': zipOf([CSV_NODAY, REV_NODAY, XML_NODAY]) } });
    expect((await runCliWith(['--bulk-download-by-date', '20260801'])).exitCode).toBe(0);
    expect(ingestVersionOf(dbPath)).toBeNull();

    setIngestVersion(dbPath, '3');
    vi.unstubAllGlobals();
    stubEgov({ head: 200, days: { '20260801': zipOf([CSV_NODAY, REV_NODAY, XML_NODAY]) } });
    expect((await runCliWith(['--bulk-download-by-date', '20260801'])).exitCode).toBe(0);
    expect(ingestVersionOf(dbPath)).toBe('3');
  });
});
