/**
 * 差分 20261217-ingest-document-order の受入テストの fixture（SPEC-EGOV-CLI-BULK-DOWNLOAD-040）。
 *
 * 説明用の XML を組み立てる。#134 に挙がった形（別表のすぐ下の号と表の交互、項の中の号と表の交互、
 * 文の途中の引用の表、条の無い附則の段落の中の引用）をまねたもので、e-Gov の本文そのものではない。
 * 本文の字は、題（AppdxTableTitle など）の字と重ならないようにしてある（「題を本文に含まない」の確かめと混ざらないため）。
 *
 * tsconfig の exclude 対象（dist には含めない）。
 */

/** 法令一覧 CSV の 1 行 */
function csvRow(args: {
  num: string;
  title: string;
  kana: string;
  lawId: string;
  date: string;
}): string {
  return [
    '法律',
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

// ---------- 部品 ----------

/** 文 */
export function sentence(text: string): string {
  return `<Sentence>${text}</Sentence>`;
}

/** 号（番号の欄と文） */
export function item(num: string, title: string, text: string): string {
  return `<Item Num="${num}"><ItemTitle>${title}</ItemTitle><ItemSentence>${sentence(text)}</ItemSentence></Item>`;
}

/** 号の細分（第一段） */
export function subitem1(num: string, title: string, text: string): string {
  return `<Subitem1 Num="${num}"><Subitem1Title>${title}</Subitem1Title><Subitem1Sentence>${sentence(text)}</Subitem1Sentence></Subitem1>`;
}

/** 表。行ごとのセルの文を受け取る。セルのあいだに空白や改行を入れない */
export function tableStruct(rows: string[][]): string {
  const rowXml = rows
    .map(
      (cells) =>
        `<TableRow>${cells.map((c) => `<TableColumn>${sentence(c)}</TableColumn>`).join('')}</TableRow>`
    )
    .join('');
  return `<TableStruct><Table>${rowXml}</Table></TableStruct>`;
}

/** 引用（改正規定が引用する表） */
export function quoteTable(rows: string[][]): string {
  return `<QuoteStruct>${tableStruct(rows)}</QuoteStruct>`;
}

/** 項。children は ParagraphSentence の後ろに並べる要素（号・表など）の XML */
export function paragraph(num: string, text: string, children: string[] = []): string {
  return `<Paragraph Num="${num}"><ParagraphNum/><ParagraphSentence>${sentence(text)}</ParagraphSentence>${children.join('')}</Paragraph>`;
}

/** 条 */
export function article(num: string, caption: string | null, paragraphs: string[]): string {
  const captionXml = caption === null ? '' : `<ArticleCaption>${caption}</ArticleCaption>`;
  return `<Article Num="${num}">${captionXml}<ArticleTitle>第${num}条</ArticleTitle>${paragraphs.join('')}</Article>`;
}

/** 本則の別表。children は題と関係する条の表記の後ろに並べる要素 */
export function appdxTable(num: string, title: string, children: string[]): string {
  return `<AppdxTable Num="${num}"><AppdxTableTitle>${title}</AppdxTableTitle>${children.join('')}</AppdxTable>`;
}

/** 附則の別表 */
export function supplAppdxTable(
  num: string,
  title: string,
  related: string,
  children: string[]
): string {
  return `<SupplProvisionAppdxTable Num="${num}"><SupplProvisionAppdxTableTitle>${title}</SupplProvisionAppdxTableTitle><RelatedArticleNum>${related}</RelatedArticleNum>${children.join('')}</SupplProvisionAppdxTable>`;
}

/** 法令の XML。main は本則の中身、after は本則の後ろ（附則・別表）に並べる要素 */
export function lawXml(args: { main: string[]; after?: string[] }): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Law Era="Showa" Year="47" Num="057" LawType="Act" Lang="ja" PromulgateMonth="06" PromulgateDay="08">
  <LawNum>昭和四十七年法律第五十七号</LawNum>
  <LawBody>
    <LawTitle Kana="じゅんじょかくにんほう" Abbrev="">順序確認法</LawTitle>
    <MainProvision>
      <Chapter Num="1">
        <ChapterTitle>第一章　総則</ChapterTitle>
        ${args.main.join('\n        ')}
      </Chapter>
    </MainProvision>
    ${(args.after ?? []).join('\n    ')}
  </LawBody>
</Law>`;
}

// ---------- 全件の zip に入れる説明用の法令 ----------

export const ORDER_LAW_ID = '347AC0000000957';
export const REV_ORDER = `${ORDER_LAW_ID}_20240401_000000000000000`;
export const CSV_ORDER = csvRow({
  num: '昭和四十七年法律第五十七号',
  title: '順序確認法',
  kana: 'じゅんじょかくにんほう',
  lawId: ORDER_LAW_ID,
  date: '20240401',
});

/** 第一条: 並びの違いが無い条（項 2 つ、号 2 つ） */
export const ORDER_ART1 = article('1', '（目的）', [
  paragraph('1', 'この法律は、順序の確かめを目的とする。', [
    item('1', '一', '最初の号の文。'),
    item('2', '二', '二番目の号の文。'),
  ]),
  paragraph('2', '前項の規定は、別に定める場合に準用する。'),
]);

/** 第二条: 項の中で号と表が交互に並ぶ */
export const ORDER_ART2 = article('2', '（区分）', [
  paragraph('1', '区分は、次のとおりとする。', [
    item('1', '一', '甲種の区分'),
    tableStruct([['甲欄の値', '百円']]),
    item('2', '二', '乙種の区分'),
    tableStruct([['乙欄の値', '二百円']]),
  ]),
]);

/** 第三条: 文の途中に引用の表がある改正規定 */
export const ORDER_ART3 = article('3', null, [
  paragraph(
    '1',
    `第二条中「${quoteTable([['旧欄の値', '五十円']])}」を「${quoteTable([['新欄の値', '六十円']])}」に改める。`
  ),
]);

/** 本則の別表: 号と表が交互に並ぶ */
export const ORDER_APPDX = appdxTable('1', '別表第一', [
  '<RelatedArticleNum>（第二条関係）</RelatedArticleNum>',
  item('1', '一', '丙種の区分'),
  tableStruct([['丙欄の値', '三百円']]),
  item('2', '二', '丁種の区分'),
  tableStruct([['丁欄の値', '四百円']]),
]);

/** 条の無い附則: 段落 2 つ。2 つ目の段落の文の途中に引用の表がある */
export const ORDER_SUPPL = `<SupplProvision AmendLawNum="令和六年三月三十一日法律第九百五十七号"><SupplProvisionLabel>附　則</SupplProvisionLabel>${paragraph('1', 'この法律は、令和六年四月一日から施行する。')}${paragraph('2', `別表第一中「${quoteTable([['戊欄の値', '七十円']])}」を削る。`)}</SupplProvision>`;

export const XML_ORDER = lawXml({
  main: [ORDER_ART1, ORDER_ART2, ORDER_ART3],
  after: [ORDER_SUPPL, ORDER_APPDX],
});

/**
 * XML_ORDER を 0.22.0 の取り込み（v0.22.0、main 0f37d89 の parseLawXml）で読んだ行。2026-12-17 JST に記録した。
 * SPEC-EGOV-CLI-BULK-DOWNLOAD-040 は「並びの違いが無い行の本文は 0.22.0 と 1 字も変わらない」
 * 「行の数・番号・見出しは変わらない」「並びの違う行も字の集まりは変わらない」と定めるので、その比べる先に使う。
 * 第二条・第三条・附則・別表の本文は、0.22.0 の並び（種類ごとにまとめ、引用の字が文の前に移る）のまま。
 */
export const ORDER_ROWS_0220 = [
  {
    article_num: '1',
    caption: '（目的）',
    chapter_path: '第一章　総則',
    body_raw:
      'この法律は、順序の確かめを目的とする。一最初の号の文。二二番目の号の文。\n前項の規定は、別に定める場合に準用する。',
  },
  {
    article_num: '2',
    caption: '（区分）',
    chapter_path: '第一章　総則',
    body_raw: '区分は、次のとおりとする。一甲種の区分二乙種の区分甲欄の値百円乙欄の値二百円',
  },
  {
    article_num: '3',
    caption: null,
    chapter_path: '第一章　総則',
    body_raw: '旧欄の値五十円新欄の値六十円第二条中「」を「」に改める。',
  },
  {
    article_num: 'Suppl1_intro',
    caption: null,
    chapter_path: '附　則',
    body_raw: 'この法律は、令和六年四月一日から施行する。\n戊欄の値七十円別表第一中「」を削る。',
  },
  {
    article_num: 'Appendix1',
    caption: '別表第一',
    chapter_path: '別表第一',
    body_raw: '（第二条関係）一丙種の区分二丁種の区分丙欄の値三百円丁欄の値四百円',
  },
] as const;

/** XML_ORDER を 0.22.1 で取り込んだときの行の本文（body_raw）。SPEC-EGOV-CLI-BULK-DOWNLOAD-040 */
export const ORDER_BODY: Record<string, string> = {
  '1': ORDER_ROWS_0220[0].body_raw,
  '2': '区分は、次のとおりとする。一甲種の区分甲欄の値百円二乙種の区分乙欄の値二百円',
  '3': '第二条中「旧欄の値五十円」を「新欄の値六十円」に改める。',
  Suppl1_intro: 'この法律は、令和六年四月一日から施行する。\n別表第一中「戊欄の値七十円」を削る。',
  Appendix1: '（第二条関係）一丙種の区分丙欄の値三百円二丁種の区分丁欄の値四百円',
};
