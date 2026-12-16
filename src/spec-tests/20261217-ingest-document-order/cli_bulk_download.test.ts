/**
 * 差分 20261217-ingest-document-order の受入テスト: cli_bulk_download
 *
 * 期待値の正本は specs/changes/20261217-ingest-document-order/specs/cli_bulk_download/spec.md。
 * - ADDED: SPEC-EGOV-CLI-BULK-DOWNLOAD-040（本文の字を、XML に書かれた順に並べる）
 *
 * 説明用の XML（src/test-helpers/ingest-document-order-fixture.ts）を parseLawXml で読む確かめと、
 * 全件の zip にして --bulk-download-everything で取り込み、articles の行を読む確かめの 2 つで書く。
 * 「0.22.0 と 1 字も変わらない」「行の数・番号・見出しは変わらない」「字の集まりは変わらない」は、
 * 0.22.0 の取り込みで読んだ値（ORDER_ROWS_0220。2026-12-17 JST に記録）と比べる。
 * e-Gov には問い合わせない（fetch を差し替える）。
 */

import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contentHashOf } from '../../services/bulk/ingester.js';
import { parseLawXml } from '../../services/bulk/xml-parser.js';
import {
  CSV_YOKIN,
  captureOutput,
  REV_YOKIN,
  runCliWith,
  setupEnv,
  stubEgov,
  type TestEnv,
  withDb,
  XML_YOKIN,
  zipOf,
} from '../../test-helpers/cli-db-harness.js';
import {
  appdxTable,
  article,
  CSV_ORDER,
  item,
  lawXml,
  ORDER_BODY,
  ORDER_ROWS_0220,
  paragraph,
  quoteTable,
  REV_ORDER,
  subitem1,
  supplAppdxTable,
  tableStruct,
  XML_ORDER,
} from '../../test-helpers/ingest-document-order-fixture.js';
import {
  CURRENT_INGEST_VERSION,
  ingestVersionOf,
  seedLawsDb,
  setIngestVersion,
} from '../../test-helpers/ingest-preamble-appendix-fixture.js';

/** 字の集まり（字を並べ替えたもの）。並びのほかが変わらないことを確かめるのに使う */
function charsOf(s: string): string {
  return [...s].sort().join('');
}

/** XML を読んだ行（article_num → 行） */
function rowsByNum(
  xml: string
): Map<string, { caption: string | null; chapter_path: string | null; body_raw: string }> {
  return new Map(parseLawXml(xml).articles.map((a) => [a.article_num, a]));
}

function bodyOf(xml: string, articleNum: string): string | undefined {
  return rowsByNum(xml).get(articleNum)?.body_raw;
}

describe('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 本文の字を XML に書かれた順に並べる（XML の読み方）', () => {
  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 spec.md の例 1: 別表のすぐ下の号・表・号・表は「一　甲表Ａ二　乙表Ｂ」', () => {
    const xml = lawXml({
      main: [article('1', null, [paragraph('1', '本則の文。')])],
      after: [
        appdxTable('1', '別表第一', [
          '<Item>一　甲</Item>',
          '<TableStruct>表Ａ</TableStruct>',
          '<Item>二　乙</Item>',
          '<TableStruct>表Ｂ</TableStruct>',
        ]),
      ],
    });
    expect(bodyOf(xml, 'Appendix1')).toBe('一　甲表Ａ二　乙表Ｂ');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 spec.md の例 2: 文の途中の引用は「第二条中「表Ｃ」を削る。」', () => {
    const xml = lawXml({
      main: [
        article('1', null, [paragraph('1', '第二条中「<QuoteStruct>表Ｃ</QuoteStruct>」を削る。')]),
      ],
    });
    expect(bodyOf(xml, '1')).toBe('第二条中「表Ｃ」を削る。');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 (1) 別表のすぐ下で号と表が交互に並ぶとき、関係する条の表記を先頭に、XML の順に並べる', () => {
    expect(bodyOf(XML_ORDER, 'Appendix1')).toBe(ORDER_BODY.Appendix1);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 (2) 項の中で号と表が交互に並ぶとき、XML の順に並べる', () => {
    expect(bodyOf(XML_ORDER, '2')).toBe(ORDER_BODY['2']);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 (3) 文の途中に引用の表が 2 つあるとき、それぞれ XML に書かれた位置に、改行も空白も足さずに置く', () => {
    expect(bodyOf(XML_ORDER, '3')).toBe(ORDER_BODY['3']);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 (4) 条の無い附則の段落の中の引用も XML の位置に置き、段落ごとの改行は今までどおり', () => {
    expect(bodyOf(XML_ORDER, 'Suppl1_intro')).toBe(ORDER_BODY.Suppl1_intro);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 (5) 並びの違いが無い条の本文は、0.22.0 の取り込みと 1 字も変わらない（改行も同じ）', () => {
    expect(bodyOf(XML_ORDER, '1')).toBe(ORDER_ROWS_0220[0].body_raw);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 行の数・番号・条の見出し・編章節の見出しは 0.22.0 と同じ', () => {
    const rows = parseLawXml(XML_ORDER).articles.map((a) => ({
      article_num: a.article_num,
      caption: a.caption,
      chapter_path: a.chapter_path,
    }));
    expect(rows).toEqual(
      ORDER_ROWS_0220.map((r) => ({
        article_num: r.article_num,
        caption: r.caption,
        chapter_path: r.chapter_path,
      }))
    );
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 並びの違う行も、字の数と字の集まりは 0.22.0 と同じ', () => {
    const rows = rowsByNum(XML_ORDER);
    for (const old of ORDER_ROWS_0220) {
      const body = rows.get(old.article_num)?.body_raw ?? '';
      expect(body.length, old.article_num).toBe(old.body_raw.length);
      expect(charsOf(body), old.article_num).toBe(charsOf(old.body_raw));
    }
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 号の中で細分と表が交互に並ぶときも、XML の順に並べる', () => {
    const xml = lawXml({
      main: [
        article('5', null, [
          paragraph('1', '次による。', [
            `<Item Num="1"><ItemTitle>一</ItemTitle><ItemSentence><Sentence>次の区分</Sentence></ItemSentence>${subitem1('1', 'イ', '第一の細分')}${tableStruct([['子欄', '一円']])}${subitem1('2', 'ロ', '第二の細分')}</Item>`,
          ]),
        ]),
      ],
    });
    expect(bodyOf(xml, '5')).toBe('次による。一次の区分イ第一の細分子欄一円ロ第二の細分');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 号の文の途中の引用も、XML に書かれた位置に置く', () => {
    const xml = lawXml({
      main: [
        article('6', null, [
          paragraph('1', '次のように改める。', [
            item('1', '一', `第四条中「${quoteTable([['己欄', '二円']])}」を改める。`),
            item('2', '二', '第五条を削る。'),
          ]),
        ]),
      ],
    });
    expect(bodyOf(xml, '6')).toBe(
      '次のように改める。一第四条中「己欄二円」を改める。二第五条を削る。'
    );
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 附則の条の文の途中の引用も、XML に書かれた位置に置く', () => {
    const xml = lawXml({
      main: [article('1', null, [paragraph('1', '本則の文。')])],
      after: [
        `<SupplProvision><SupplProvisionLabel>附　則</SupplProvisionLabel>${article('2', null, [paragraph('1', `別表中「${quoteTable([['庚欄', '三円']])}」を削る。`)])}</SupplProvision>`,
      ],
    });
    expect(bodyOf(xml, 'Suppl1_2')).toBe('別表中「庚欄三円」を削る。');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 附則の別表で号と表が交互に並ぶときも、関係する条の表記を先頭に、XML の順に並べる', () => {
    const xml = lawXml({
      main: [article('1', null, [paragraph('1', '本則の文。')])],
      after: [
        `<SupplProvision><SupplProvisionLabel>附　則</SupplProvisionLabel>${article('1', null, [paragraph('1', 'この法律は、公布の日から施行する。')])}${supplAppdxTable(
          '1',
          '附則別表',
          '（附則第一条関係）',
          [
            item('1', '一', '辛種'),
            tableStruct([['辛欄', '四円']]),
            item('2', '二', '壬種'),
            tableStruct([['壬欄', '五円']]),
          ]
        )}</SupplProvision>`,
      ],
    });
    expect(bodyOf(xml, 'Suppl1_Appendix1')).toBe('（附則第一条関係）一辛種辛欄四円二壬種壬欄五円');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 引用の中のルビは、読みを除いて元の位置に置く（SPEC-EGOV-CLI-BULK-DOWNLOAD-034 の扱いは変えない）', () => {
    const xml = lawXml({
      main: [
        article('7', null, [
          paragraph(
            '1',
            '第八条中「<QuoteStruct><TableStruct><Table><TableRow><TableColumn><Sentence>未決<Ruby>勾<Rt>こう</Rt></Ruby>留の欄</Sentence></TableColumn></TableRow></Table></TableStruct></QuoteStruct>」を削る。'
          ),
        ]),
      ],
    });
    expect(bodyOf(xml, '7')).toBe('第八条中「未決勾留の欄」を削る。');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 本則の別表類の番号の振り方は変えない（XML で様式が別表より前でも、別表が Appendix1）', () => {
    const xml = lawXml({
      main: [article('1', null, [paragraph('1', '本則の文。')])],
      after: [
        '<AppdxStyle Num="1"><AppdxStyleTitle>様式第一</AppdxStyleTitle><StyleStruct><Style><Sentence>癸の記載事項。</Sentence></Style></StyleStruct></AppdxStyle>',
        appdxTable('1', '別表第一', [tableStruct([['子丑の値', '六円']])]),
      ],
    });
    const rows = rowsByNum(xml);
    expect(rows.get('Appendix1')?.caption).toBe('別表第一');
    expect(rows.get('Appendix1')?.body_raw).toBe('子丑の値六円');
    expect(rows.get('Appendix2')?.caption).toBe('様式第一');
    expect(rows.get('Appendix2')?.body_raw).toBe('癸の記載事項。');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 SPEC-EGOV-CLI-BULK-DOWNLOAD-014 0.22.0 の取り込みとは content_hash が変わり、やり直すと全件を入れ直す', () => {
    // 0.22.0（main 0f37d89）の contentHashOf(XML_ORDER)。2026-12-17 JST に記録した
    const hashOfV0220 = '242976a6d3e28b54dcf27a752b9cd8f6a441b336d89045a955ba768c05dc0ed5';
    expect(contentHashOf(Buffer.from(XML_ORDER))).not.toBe(hashOfV0220);
  });
});

// ---------- 全件の zip から取り込む ----------

interface DbRow {
  article_num: string;
  body: string;
  body_raw: string;
}

let env: TestEnv;
let dbPath: string;

beforeEach(() => {
  env = setupEnv('td-ingest-order-bulk-');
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

const ZIP_ORDER = (): Buffer =>
  zipOf([CSV_ORDER, REV_ORDER, XML_ORDER], [CSV_YOKIN, REV_YOKIN, XML_YOKIN]);

async function bulkEverything(zip: Buffer = ZIP_ORDER()): Promise<number> {
  stubEgov({ full: zip });
  const r = await runCliWith(['--bulk-download-everything']);
  vi.unstubAllGlobals();
  return r.exitCode;
}

function dbRowsOf(rev: string): DbRow[] {
  return withDb(
    dbPath,
    (db) =>
      db
        .prepare(
          'SELECT article_num, body, body_raw FROM articles WHERE law_revision_id = ? ORDER BY article_num'
        )
        .all(rev) as DbRow[]
  );
}

describe('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 --bulk-download-everything で取り込んだ行', () => {
  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 articles の body_raw は XML の順に並ぶ', async () => {
    expect(await bulkEverything()).toBe(0);
    const rows = dbRowsOf(REV_ORDER);
    expect(rows.map((r) => r.article_num).sort()).toEqual(
      ORDER_ROWS_0220.map((r) => r.article_num).sort()
    );
    for (const r of rows) {
      expect(r.body_raw, r.article_num).toBe(ORDER_BODY[r.article_num]);
    }
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 検索用の本文（body）も同じ順に並ぶ', async () => {
    expect(await bulkEverything()).toBe(0);
    const byNum = new Map(dbRowsOf(REV_ORDER).map((r) => [r.article_num, r.body]));
    const inOrder = (body: string | undefined, words: string[]): boolean => {
      const idx = words.map((w) => body?.indexOf(w) ?? -1);
      return idx.every((i) => i >= 0) && idx.every((i, k) => k === 0 || idx[k - 1] < i);
    };
    expect(inOrder(byNum.get('2'), ['甲種の区分', '甲欄の値', '乙種の区分', '乙欄の値'])).toBe(
      true
    );
    expect(inOrder(byNum.get('3'), ['第二条中', '旧欄の値', 'を', '新欄の値', 'に改める'])).toBe(
      true
    );
    expect(
      inOrder(byNum.get('Suppl1_intro'), ['施行する', '別表第一中', '戊欄の値', 'を削る'])
    ).toBe(true);
    expect(
      inOrder(byNum.get('Appendix1'), ['丙種の区分', '丙欄の値', '丁種の区分', '丁欄の値'])
    ).toBe(true);
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 SPEC-EGOV-CLI-BULK-DOWNLOAD-039 取り込み終えると、取り込みの版の記録は 5', async () => {
    expect(CURRENT_INGEST_VERSION).toBe(5);
    expect(await bulkEverything()).toBe(0);
    expect(ingestVersionOf(dbPath)).toBe('5');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 記録が 4 の DB（0.22.0 で作った DB）も、取り込み終えると 5 に書き換える', async () => {
    await seedLawsDb(dbPath, '4');
    expect(await bulkEverything()).toBe(0);
    expect(ingestVersionOf(dbPath)).toBe('5');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-040 SPEC-EGOV-CLI-BULK-DOWNLOAD-014 0.22.0 で取り込んだ行は、XML が同じでも、やり直すと XML の順の本文に入れ直す', async () => {
    expect(await bulkEverything()).toBe(0);
    // 0.22.0 で取り込んだ状態にする: 本文を 0.22.0 の並びに、content_hash を 0.22.0 の値に、記録を 4 に戻す
    const db = new Database(dbPath);
    try {
      const upd = db.prepare(
        'UPDATE articles SET body_raw = ? WHERE law_revision_id = ? AND article_num = ?'
      );
      for (const r of ORDER_ROWS_0220) upd.run(r.body_raw, REV_ORDER, r.article_num);
      db.prepare('UPDATE laws SET content_hash = ? WHERE law_revision_id = ?').run(
        '242976a6d3e28b54dcf27a752b9cd8f6a441b336d89045a955ba768c05dc0ed5',
        REV_ORDER
      );
    } finally {
      db.close();
    }
    setIngestVersion(dbPath, '4');

    expect(await bulkEverything()).toBe(0);
    for (const r of dbRowsOf(REV_ORDER)) {
      expect(r.body_raw, r.article_num).toBe(ORDER_BODY[r.article_num]);
    }
    expect(ingestVersionOf(dbPath)).toBe('5');
  });
});
