/**
 * 差分 20261214-ingest-preamble-appendix の受入テストの fixture。
 *
 * spec.md の例に挙がった法令（XML は 2026-12-14 JST に e-Gov の全件の zip で確かめたもの）の形をまねた、
 * 説明用の XML と、それを入れた全件の zip を組み立てる。本文は短くしてあり、e-Gov の本文そのものではない。
 *
 * - 日本国憲法（321CONSTITUTION）: 前文（段落 4 つ、ParagraphNum は空）と本則の条 1 つ（036）
 * - 運輸事業の振興の助成に関する法律施行規則（423M60000808001）: 附則 3 本（037）
 *   - 1 本目: 条 2 つと附則別表
 *   - 2 本目: 段落だけ（条なし）と附則別表（排水基準を定める省令の 6 本目の附則の形）
 *   - 3 本目: 条 1 つと、様式・別表・付録が交互に並ぶ 6 つ（題も本文も空の様式、題だけの様式を含む）
 * - 森林の保健機能の増進に関する特別措置法施行規則（402M50000200018）: 付録・書式・別表・様式を交互に並べた本則の後ろ（038）
 * - 森林環境税…の納付手続の特例に関する省令（506M60000040008）: 書式 3 つ（題だけ・題も本文も空・本文あり）と、字の無い前文（036・038）
 *
 * tsconfig の exclude 対象（dist には含めない）。
 */

import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { initSchema } from '../db/schema.js';
import { ingestZip } from '../services/bulk/ingester.js';
import { createMemoryZip } from '../services/bulk/zip-reader.js';
import { CSV_YOKIN, csvText, REV_YOKIN, XML_YOKIN, zipOf } from './cli-db-harness.js';

/** 法令一覧 CSV の 1 行 */
function csvRow(args: {
  type: string;
  num: string;
  title: string;
  kana: string;
  lawId: string;
  date: string;
}): string {
  return [
    args.type,
    args.num,
    args.title,
    args.kana,
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    args.lawId,
    `https://laws.e-gov.go.jp/law/${args.lawId}/${args.date}_000000000000000`,
    '',
  ].join(',');
}

function paragraph(sentence: string): string {
  return `<Paragraph Num="1"><ParagraphNum/><ParagraphSentence><Sentence>${sentence}</Sentence></ParagraphSentence></Paragraph>`;
}

function article(num: string, sentence: string): string {
  return `<Article Num="${num}"><ArticleTitle>第${num}条</ArticleTitle>${paragraph(sentence)}</Article>`;
}

/** 表の XML。行ごとのセルの文を受け取る。セルのあいだに空白や改行を入れない */
function tableStruct(rows: string[][]): string {
  const rowXml = rows
    .map(
      (cells) =>
        `<TableRow>${cells.map((c) => `<TableColumn><Sentence>${c}</Sentence></TableColumn>`).join('')}</TableRow>`
    )
    .join('');
  return `<TableStruct><Table>${rowXml}</Table></TableStruct>`;
}

const FIG = '<Fig src="./pict/2FH00000000001.pdf"/>';

// ---------- 日本国憲法（前文） ----------

export const CONSTITUTION_LAW_ID = '321CONSTITUTION';
export const REV_CONSTITUTION = '321CONSTITUTION_19470503_000000000000000';
export const CSV_CONSTITUTION = csvRow({
  type: '憲法',
  num: '昭和二十一年憲法',
  title: '日本国憲法',
  kana: 'にほんこくけんぽう',
  lawId: CONSTITUTION_LAW_ID,
  date: '19470503',
});

/** 前文の 4 つの段落の、取り込んだ後の文（3 つ目はルビの付く字を含む） */
export const PREAMBLE_PARAGRAPHS = [
  '日本国民は、正当に選挙された国会における代表者を通じて行動し、この憲法を確定する。',
  'そもそも国政は、国民の厳粛な信託によるものである。',
  '日本国民は、恒久の平和を念願する。',
  '日本国民は、国家の名誉にかけ、この崇高な理想と目的を達成することを誓ふ。',
] as const;

export const XML_CONSTITUTION = `<?xml version="1.0" encoding="UTF-8"?>
<Law Era="Showa" Year="21" Num="000" LawType="Constitution" Lang="ja" PromulgateMonth="11" PromulgateDay="03">
  <LawNum>昭和二十一年憲法</LawNum>
  <LawBody>
    <LawTitle Kana="にほんこくけんぽう">日本国憲法</LawTitle>
    <Preamble>
      ${paragraph(PREAMBLE_PARAGRAPHS[0])}
      ${paragraph(PREAMBLE_PARAGRAPHS[1])}
      ${paragraph('日本国民は、<Ruby>恒<Rt>こう</Rt></Ruby>久の平和を念願する。')}
      ${paragraph(PREAMBLE_PARAGRAPHS[3])}
    </Preamble>
    <MainProvision>
      <Chapter Num="1">
        <ChapterTitle>第一章　天皇</ChapterTitle>
        ${article('1', '天皇は、日本国の象徴である。')}
      </Chapter>
    </MainProvision>
  </LawBody>
</Law>`;

// ---------- 運輸事業の振興の助成に関する法律施行規則（附則の別表・様式・付録） ----------

export const UNYU_LAW_ID = '423M60000808001';
export const REV_UNYU = '423M60000808001_20230401_000000000000000';
export const CSV_UNYU = csvRow({
  type: '府省令',
  num: '平成二十三年総務省・国土交通省令第一号',
  title: '運輸事業の振興の助成に関する法律施行規則',
  kana: 'うんゆじぎょうのしんこうのじょせいにかんするほうりつしこうきそく',
  lawId: UNYU_LAW_ID,
  date: '20230401',
});

/** 1 本目の附則の附則別表のセル */
const SUPPL1_TABLE = [
  ['交付年度の前々年度における営業用バス等の軽油使用量の総計の算定方法', '区分'],
  ['営業用バスの標準軽油使用量', '一キロリットル'],
];
/** 1 本目の附則の附則別表の行の body_raw（関係する条の表記を先頭に、セルを区切らずにつなぐ） */
export const SUPPL1_APPENDIX1_BODY = `（附則第二条関係）${SUPPL1_TABLE.flat().join('')}`;

/** 2 本目の附則（段落だけ）の段落の文 */
export const SUPPL2_INTRO_SENTENCE = 'この省令は、公布の日から施行する。第二の附則。';
const SUPPL2_TABLE = [
  ['項目', '業種', '許容限度'],
  ['水素イオン濃度', '鉱業', '五・八以上八・六以下'],
];
export const SUPPL2_APPENDIX1_BODY = SUPPL2_TABLE.flat().join('');

/** 3 本目の附則の、様式・別表・付録の本文 */
export const SUPPL3_STYLE1_TEXT = '附則様式第一号の記載事項として船舶の名称を書く。';
export const SUPPL3_TABLE1_TEXT = '附則別表第一の油の排出量の基準。';
export const SUPPL3_TABLE2_TEXT = '附則別表第二の有害液体物質の区分。';
export const SUPPL3_APPDX_TEXT = '（ＡＢ＋ＣＤ）／ＥＦ';

export const XML_UNYU = `<?xml version="1.0" encoding="UTF-8"?>
<Law Era="Heisei" Year="23" Num="001" LawType="MinisterialOrdinance" Lang="ja" PromulgateMonth="03" PromulgateDay="31">
  <LawNum>平成二十三年総務省・国土交通省令第一号</LawNum>
  <LawBody>
    <LawTitle Kana="うんゆじぎょうのしんこうのじょせいにかんするほうりつしこうきそく">運輸事業の振興の助成に関する法律施行規則</LawTitle>
    <MainProvision>
      ${article('1', '運輸事業振興助成交付金の交付について定める。')}
    </MainProvision>
    <SupplProvision>
      <SupplProvisionLabel>附　則</SupplProvisionLabel>
      ${article('1', 'この省令は、公布の日から施行する。')}
      ${article('2', '交付金の額は、附則別表により算定する。')}
      <SupplProvisionAppdxTable Num="1"><SupplProvisionAppdxTableTitle>附則別表</SupplProvisionAppdxTableTitle><RelatedArticleNum>（附則第二条関係）</RelatedArticleNum>${tableStruct(SUPPL1_TABLE)}</SupplProvisionAppdxTable>
    </SupplProvision>
    <SupplProvision AmendLawNum="改正2">
      <SupplProvisionLabel>附　則</SupplProvisionLabel>
      ${paragraph(SUPPL2_INTRO_SENTENCE)}
      <SupplProvisionAppdxTable Num="1"><SupplProvisionAppdxTableTitle>附則別表</SupplProvisionAppdxTableTitle>${tableStruct(SUPPL2_TABLE)}</SupplProvisionAppdxTable>
    </SupplProvision>
    <SupplProvision AmendLawNum="改正3">
      <SupplProvisionLabel>附　則</SupplProvisionLabel>
      ${article('1', 'この省令は、公布の日から施行する。第三の附則。')}
      <SupplProvisionAppdxStyle Num="1"><SupplProvisionAppdxStyleTitle>附則第一号様式</SupplProvisionAppdxStyleTitle><StyleStruct><Style><Sentence>${SUPPL3_STYLE1_TEXT}</Sentence></Style></StyleStruct></SupplProvisionAppdxStyle>
      <SupplProvisionAppdxTable Num="1"><SupplProvisionAppdxTableTitle>附則別表第一</SupplProvisionAppdxTableTitle>${tableStruct([[SUPPL3_TABLE1_TEXT]])}</SupplProvisionAppdxTable>
      <SupplProvisionAppdxStyle Num="2"><StyleStruct><Style>${FIG}</Style></StyleStruct></SupplProvisionAppdxStyle>
      <SupplProvisionAppdx Num="1"><ArithFormulaNum>附則付録</ArithFormulaNum><ArithFormula>${SUPPL3_APPDX_TEXT}</ArithFormula></SupplProvisionAppdx>
      <SupplProvisionAppdxStyle Num="3"><SupplProvisionAppdxStyleTitle>附則第二号様式</SupplProvisionAppdxStyleTitle><StyleStruct><Style>${FIG}</Style></StyleStruct></SupplProvisionAppdxStyle>
      <SupplProvisionAppdxTable Num="2"><SupplProvisionAppdxTableTitle>附則別表第二</SupplProvisionAppdxTableTitle>${tableStruct([[SUPPL3_TABLE2_TEXT]])}</SupplProvisionAppdxTable>
    </SupplProvision>
  </LawBody>
</Law>`;

// ---------- 森林の保健機能の増進に関する特別措置法施行規則（本則の書式と付録） ----------

export const SHINRIN_LAW_ID = '402M50000200018';
export const REV_SHINRIN = '402M50000200018_20200401_000000000000000';
export const CSV_SHINRIN = csvRow({
  type: '府省令',
  num: '平成二年農林水産省令第十八号',
  title: '森林の保健機能の増進に関する特別措置法施行規則',
  kana: 'しんりんのほけんきのうのぞうしんにかんするとくべつそちほうしこうきそく',
  lawId: SHINRIN_LAW_ID,
  date: '20200401',
});

export const SHINRIN_APPDX1_FORMULA = '（ΣＡｉ＋ΣＢｉ）／（ΣＡｉ／０．１＋ΣＢｉ／０．３）';
export const SHINRIN_APPDX2_FORMULA = 'ΣＣｉ／ΣＤｉ';
export const SHINRIN_TABLE_TEXT = '森林保健施設の整備の基準の表。';
export const SHINRIN_STYLE_TEXT = '様式第一の記載事項。';
export const SHINRIN_FORMAT_TEXT = '書式の記載事項として施設の名称を書く。';

/** 付録・書式・別表・付録・様式の順に並べる（番号は 別表 → 様式 → 書式 → 付録 の順に振られる見込み） */
export const XML_SHINRIN = `<?xml version="1.0" encoding="UTF-8"?>
<Law Era="Heisei" Year="02" Num="018" LawType="MinisterialOrdinance" Lang="ja" PromulgateMonth="06" PromulgateDay="01">
  <LawNum>平成二年農林水産省令第十八号</LawNum>
  <LawBody>
    <LawTitle Kana="しんりんのほけんきのうのぞうしんにかんするとくべつそちほうしこうきそく">森林の保健機能の増進に関する特別措置法施行規則</LawTitle>
    <MainProvision>
      ${article('1', '森林保健施設の整備について定める。')}
    </MainProvision>
    <Appdx><ArithFormulaNum>付録第一</ArithFormulaNum><RelatedArticleNum>（第二条関係）</RelatedArticleNum><ArithFormula>${SHINRIN_APPDX1_FORMULA}</ArithFormula></Appdx>
    <AppdxFormat Num="1"><AppdxFormatTitle>別記書式</AppdxFormatTitle><FormatStruct><Format><Sentence>${SHINRIN_FORMAT_TEXT}</Sentence></Format></FormatStruct></AppdxFormat>
    <AppdxTable Num="1"><AppdxTableTitle>別表（第一条関係）</AppdxTableTitle>${tableStruct([[SHINRIN_TABLE_TEXT]])}</AppdxTable>
    <Appdx><ArithFormulaNum>付録第二</ArithFormulaNum><ArithFormula>${SHINRIN_APPDX2_FORMULA}</ArithFormula></Appdx>
    <AppdxStyle Num="1"><AppdxStyleTitle>様式第一</AppdxStyleTitle><StyleStruct><Style><Sentence>${SHINRIN_STYLE_TEXT}</Sentence></Style></StyleStruct></AppdxStyle>
  </LawBody>
</Law>`;

// ---------- 森林環境税の納付手続の特例に関する省令（題だけの書式、字の無い前文） ----------

export const SHINRINZEI_LAW_ID = '506M60000040008';
export const REV_SHINRINZEI = '506M60000040008_20240101_000000000000000';
export const CSV_SHINRINZEI = csvRow({
  type: '府省令',
  num: '令和六年総務省令第八号',
  title:
    '森林環境税及び森林環境譲与税に関する法律に基づく森林環境税に係る徴収金の納付手続の特例に関する省令',
  kana: 'しんりんかんきょうぜいおよびしんりんかんきょうじょうよぜいにかんするほうりつにもとづくしんりんかんきょうぜいにかかるちょうしゅうきんののうふてつづきのとくれいにかんするしょうれい',
  lawId: SHINRINZEI_LAW_ID,
  date: '20240101',
});

export const SHINRINZEI_FORMAT3_TEXT = '納付書の記載事項として納付者の氏名を書く。';

export const XML_SHINRINZEI = `<?xml version="1.0" encoding="UTF-8"?>
<Law Era="Reiwa" Year="06" Num="008" LawType="MinisterialOrdinance" Lang="ja" PromulgateMonth="01" PromulgateDay="01">
  <LawNum>令和六年総務省令第八号</LawNum>
  <LawBody>
    <LawTitle Kana="しんりんかんきょうぜい">森林環境税及び森林環境譲与税に関する法律に基づく森林環境税に係る徴収金の納付手続の特例に関する省令</LawTitle>
    <Preamble><Paragraph Num="1"><ParagraphNum/><ParagraphSentence><Sentence/></ParagraphSentence></Paragraph></Preamble>
    <MainProvision>
      ${article('1', '森林環境税に係る徴収金の納付の手続について定める。')}
    </MainProvision>
    <AppdxFormat Num="1"><AppdxFormatTitle>別紙書式</AppdxFormatTitle><FormatStruct><Format>${FIG}</Format></FormatStruct></AppdxFormat>
    <AppdxFormat Num="2"><FormatStruct><Format>${FIG}</Format></FormatStruct></AppdxFormat>
    <AppdxFormat Num="3"><AppdxFormatTitle>別紙書式第三</AppdxFormatTitle><FormatStruct><Format><Sentence>${SHINRINZEI_FORMAT3_TEXT}</Sentence></Format></FormatStruct></AppdxFormat>
  </LawBody>
</Law>`;

/** 5 法令（上の 4 つと、前文も別表類も無い預金保険法）を入れた全件の zip */
export function fullZip(): Buffer {
  return zipOf(
    [CSV_CONSTITUTION, REV_CONSTITUTION, XML_CONSTITUTION],
    [CSV_UNYU, REV_UNYU, XML_UNYU],
    [CSV_SHINRIN, REV_SHINRIN, XML_SHINRIN],
    [CSV_SHINRINZEI, REV_SHINRINZEI, XML_SHINRINZEI],
    [CSV_YOKIN, REV_YOKIN, XML_YOKIN]
  );
}

// ---------- 入れ直しの案内（SPEC-EGOV-SEARCH-FULLTEXT-045、SPEC-EGOV-CLI-STATUS-015） ----------

/**
 * 今の取り込みの版（SPEC-EGOV-CLI-BULK-DOWNLOAD-039・040）。0.22.0 は 4、0.22.1 は 5。
 * 「取り込みが今の版の DB」を用意するテストは、数字を直に書かずにこの値を使う。
 */
export const CURRENT_INGEST_VERSION = 5;

export const NPX_EVERYTHING =
  'npx -y @shuji-bonji/houki-egov-mcp@latest --bulk-download-everything';

/** 案内のコマンド（SPEC-EGOV-DB-SCHEMA-029）。dbPath はホームディレクトリの外の HOUKI_EGOV_DB_PATH の値 */
export function everythingCommand(dbPath?: string): string {
  return dbPath === undefined ? NPX_EVERYTHING : `HOUKI_EGOV_DB_PATH='${dbPath}' ${NPX_EVERYTHING}`;
}

/** SPEC-EGOV-SEARCH-FULLTEXT-045 の note。shownPath は SPEC-EGOV-SEARCH-FULLTEXT-042 の形のパス */
export function reingestNote(shownPath: string, command: string): string {
  return `このローカル DB (${shownPath}) は、houki-egov-mcp を更新する前に取り込んだものです。今の houki-egov-mcp なら探せる部分が入っていなかったり、本文が前の形のままだったりすることがあります。\`${command}\` を 1 回実行すると、取り込み直して解消します（全件の zip 約 290 MB を取得し、10 分ほどかかります）`;
}

/** SPEC-EGOV-SEARCH-FULLTEXT-045 の next_actions */
export function reingestNextActions(command: string): Array<Record<string, unknown>> {
  return [
    {
      action: 'bulk_download_everything',
      reason: 'ローカル DB を今の houki-egov-mcp で取り込み直すと、検索に出ない部分が無くなります',
      example: { command },
    },
  ];
}

/** SPEC-EGOV-CLI-STATUS-015 の [WARN] の行 */
export function reingestWarnLine(command: string): string {
  return `[WARN] この DB は、houki-egov-mcp を更新する前に取り込んだものです。検索に出ない部分があることがあります。${command} を 1 回実行すると取り込み直します（全件の zip 約 290 MB を取得します）`;
}

// ---------- DB を用意する・読む ----------

/**
 * 版 3 の DB を作って預金保険法（条 2 つ）を取り込み、取り込みの版の記録（schema_meta の ingest_version）を
 * ingestVersion にする。null なら記録の行を置かない（0.21.2 までに作った DB と同じ形）。
 * lastSyncDate を渡せば同期の状態も書く。
 */
export async function seedLawsDb(
  dbPath: string,
  ingestVersion: string | null,
  lastSyncDate?: string
): Promise<void> {
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  try {
    initSchema(db);
    await ingestZip({
      db,
      zip: createMemoryZip([
        { path: 'all_law_list.csv', content: csvText([CSV_YOKIN]) },
        { path: `${REV_YOKIN}/${REV_YOKIN}.xml`, content: XML_YOKIN },
      ]),
      source: 'all_xml',
      updateSyncState: false,
    });
    if (lastSyncDate) {
      db.prepare(
        `INSERT INTO sync_state (id, last_sync_date, last_full_dl_at, total_laws, bulk_source)
         VALUES (1, ?, '2026-12-01T03:00:00.000Z', 1, 'all_xml')`
      ).run(lastSyncDate);
    }
  } finally {
    db.close();
  }
  setIngestVersion(dbPath, ingestVersion);
}

/** 取り込みの版の記録を書き換える。null なら行を消す */
export function setIngestVersion(dbPath: string, value: string | null): void {
  const db = new Database(dbPath);
  try {
    db.prepare("DELETE FROM schema_meta WHERE key = 'ingest_version'").run();
    if (value !== null) {
      db.prepare("INSERT INTO schema_meta (key, value) VALUES ('ingest_version', ?)").run(value);
    }
  } finally {
    db.close();
  }
}

/** schema_meta の全行（key の順）。DB のファイルが無ければ null */
export function schemaMetaOf(dbPath: string): Array<{ key: string; value: string }> | null {
  if (!existsSync(dbPath)) return null;
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    const hasTable = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_meta'")
      .get();
    if (!hasTable) return [];
    return db.prepare('SELECT key, value FROM schema_meta ORDER BY key').all() as Array<{
      key: string;
      value: string;
    }>;
  } finally {
    db.close();
  }
}

/** 取り込みの版の記録の値。行が無いとき・DB が無いときは null */
export function ingestVersionOf(dbPath: string): string | null {
  return schemaMetaOf(dbPath)?.find((r) => r.key === 'ingest_version')?.value ?? null;
}
