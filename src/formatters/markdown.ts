/**
 * 法令を Markdown に整形する。
 *
 * 出力規約:
 * - 見出しは `# 法令名 第X条第Y項第Z号`（指定された粒度に応じて）。枝番号の条は `第70条の6`
 * - 号は `ItemTitle` の漢数字を行頭に置き（`八 資産の譲渡等　事業として…`）、
 *   Column の間は全角空白、号の下のイ・ロ・ハ（Subitem1〜10）は Markdown の箇条書きにする
 * - 表（TableStruct）は Markdown の表にし、前後に空行を入れる
 * - 末尾に必ず出典 URL と取得日時を付ける
 * - 本MCPは事実情報の提示に徹し、判断・解釈は加えない
 */

import { EGOV_API } from '../config.js';
import type { LawNode } from '../services/egov-client.js';
import {
  appendixTitleTag,
  extractText,
  findChildByTag,
  findChildrenByTag,
  getArticleCaption,
  type SupplAppendix,
  type SupplAppendixInfo,
  type SupplProvisionToc,
  type TocNode,
} from '../services/law-tree.js';
import { formatArticleLabel, formatItemLabel, fromEgovArticleNum } from '../utils/article-num.js';

export interface FormatArticleOptions {
  lawTitle: string;
  lawId: string;
  article: LawNode;
  /** 項を指定して取得する場合 */
  paragraph?: LawNode;
  /** 号を指定して取得する場合 */
  item?: LawNode;
  retrievedAt: string;
  at?: string;
  /**
   * 附則の中の条のとき（SPEC-EGOV-GET-LAW-043）。`index` は附則の番号、`label` は
   * `formatSupplProvisionLabel()` の文（`附則(27) 平成八年六月一四日法律第八二号（抄）`）
   */
  suppl?: { index: number; label: string };
}

/**
 * 条文を Markdown に整形する。
 * paragraph / item 指定があればその範囲だけ出力。
 */
export function formatArticleMarkdown(opts: FormatArticleOptions): string {
  const { lawTitle, lawId, article, paragraph, item, retrievedAt, at, suppl } = opts;
  const articleNum = article.attr?.Num ?? '';
  // 附則の条は「附則(27) 第100条」の形にする（本則の条と見分けるため）
  const articleLabel = `${suppl ? `附則(${suppl.index}) ` : ''}${formatArticleLabel(articleNum)}`;
  const caption = getArticleCaption(article);

  // 見出し
  let header: string;
  if (item && paragraph) {
    header = `# ${lawTitle} ${articleLabel}第${paragraph.attr?.Num}項${formatItemLabel(item.attr?.Num ?? '')}`;
  } else if (paragraph) {
    header = `# ${lawTitle} ${articleLabel}第${paragraph.attr?.Num}項`;
  } else {
    header = `# ${lawTitle} ${articleLabel}`;
  }

  // 本文
  let body: string;
  if (item) {
    body = joinLines(formatProvisionLines(item));
  } else if (paragraph) {
    body = formatParagraph(paragraph);
  } else {
    body = formatArticleBody(article);
  }

  const url = EGOV_API.publicLawUrl(lawId);
  const lines = [header];
  if (suppl) lines.push(suppl.label);
  if (caption) lines.push(caption);
  lines.push('', body, '', '---', '出典：e-Gov法令検索（デジタル庁）', `URL: ${url}`);
  if (at) lines.push(`時点: ${at}`);
  lines.push(`取得日時: ${retrievedAt}`);
  return lines.join('\n');
}

/**
 * Article 全体を Markdown に整形（全項・全号を含む）。
 */
export function formatArticleBody(article: LawNode): string {
  const paragraphs = findChildrenByTag(article, 'Paragraph');
  return paragraphs.map((p) => formatParagraph(p)).join('\n\n');
}

/**
 * 前文を Markdown にする（SPEC-EGOV-GET-LAW-044）。
 *
 * 段落を空行で区切って並べ、2 つ目以降の段落にも項番号の行を付けない。
 */
export function formatPreambleMarkdown(opts: {
  lawTitle: string;
  lawId: string;
  preamble: LawNode;
  retrievedAt: string;
  at?: string;
}): string {
  const { lawTitle, lawId, preamble, retrievedAt, at } = opts;
  const body = findChildrenByTag(preamble, 'Paragraph')
    .map((p) => formatParagraph(p, false))
    .filter(Boolean)
    .join('\n\n');
  const lines = [`# ${lawTitle} 前文`, '', body];
  pushSource(lines, lawId, retrievedAt, at);
  return lines.join('\n');
}

/** 図だけで字の無い様式の本文の代わりに置く 1 行（SPEC-EGOV-GET-LAW-045） */
export const FIGURE_ONLY_APPENDIX_LINE =
  '（この様式は図だけです。図は list_attachments で探せます）';

/** 別表類の題と関係する条の表記をつないだ 1 行（`附則別表（附則第二条関係）`）。どちらも無ければ空文字 */
export function formatAppendixTitle(a: SupplAppendixInfo): string {
  return `${a.title ?? ''}${a.related_article ?? ''}`;
}

/**
 * 附則の別表・様式・付録の本文を Markdown にする（SPEC-EGOV-GET-LAW-045・SPEC-EGOV-GET-LAW-RANGE-036）。
 *
 * 表は Markdown の表、表でない字は要素ごとに 1 行、図は字にしない。
 * 字が 1 つも無いとき（図だけの様式）は、本文の代わりに `FIGURE_ONLY_APPENDIX_LINE` を置く。
 */
export function formatAppendixBody(appendix: LawNode): string {
  const titleTag = appendixTitleTag(appendix.tag);
  const lines: string[] = [];
  for (const child of appendix.children ?? []) {
    if (typeof child !== 'object' || child.tag === titleTag || child.tag === 'RelatedArticleNum') {
      continue;
    }
    lines.push(...appendixContentLines(child));
  }
  const body = joinLines(lines);
  return body || FIGURE_ONLY_APPENDIX_LINE;
}

/** 別表類の中身の要素を行の配列にする。入れ物の要素（StyleStruct・Style など）は中に降りる */
function appendixContentLines(node: LawNode): string[] {
  switch (node.tag) {
    case 'Fig':
      return [];
    case 'TableStruct':
      return formatTableStructLines(node);
    case 'Paragraph':
      return [formatParagraph(node), ''];
    case 'Item':
      return formatProvisionLines(node);
    case 'Remarks':
      return formatRemarksLines(node);
  }
  const children = node.children ?? [];
  // 字を直に持つ要素（Sentence・題など）は 1 行にする
  if (children.some((c) => typeof c === 'string')) {
    const text = extractText(node).trim();
    return text ? [text] : [];
  }
  return children.flatMap((c) => (typeof c === 'object' ? appendixContentLines(c) : []));
}

/**
 * 附則の別表・様式・付録 1 つを Markdown にする（SPEC-EGOV-GET-LAW-045）。
 *
 * 1 行目は `# <法令名> 附則(<n>) 別表(<m>)`（様式と付録も 別表 と書く）、2 行目は附則の呼び名、
 * 3 行目は題と関係する条の表記（どちらも無ければ置かない）。
 */
export function formatSupplAppendixMarkdown(opts: {
  lawTitle: string;
  lawId: string;
  /** 附則の番号 */
  supplIndex: number;
  /** `formatSupplProvisionLabel()` の文 */
  supplLabel: string;
  appendix: SupplAppendix;
  retrievedAt: string;
  at?: string;
}): string {
  const { lawTitle, lawId, supplIndex, supplLabel, appendix, retrievedAt, at } = opts;
  const lines = [`# ${lawTitle} 附則(${supplIndex}) 別表(${appendix.index})`, supplLabel];
  const title = formatAppendixTitle(appendix);
  if (title) lines.push(title);
  lines.push('', formatAppendixBody(appendix.node));
  pushSource(lines, lawId, retrievedAt, at);
  return lines.join('\n');
}

/** 範囲取得で別表類 1 つを Markdown の節にする（`## 別表(<m>) <題><関係する条の表記>`。SPEC-EGOV-GET-LAW-RANGE-036） */
export function formatRangeAppendixSection(appendix: SupplAppendix): string {
  const title = formatAppendixTitle(appendix);
  const lines = [`## 別表(${appendix.index})${title ? ` ${title}` : ''}`, ''];
  lines.push(formatAppendixBody(appendix.node));
  return joinLines(lines);
}

/** 末尾の出典の行（SPEC-EGOV-GET-LAW-021） */
function pushSource(lines: string[], lawId: string, retrievedAt: string, at?: string): void {
  lines.push(
    '',
    '---',
    '出典：e-Gov法令検索（デジタル庁）',
    `URL: ${EGOV_API.publicLawUrl(lawId)}`
  );
  if (at) lines.push(`時点: ${at}`);
  lines.push(`取得日時: ${retrievedAt}`);
}

/** 項の子のうち、本文として出さないもの（項番号・項見出し） */
const PARAGRAPH_SKIP_TAGS = new Set(['ParagraphNum', 'ParagraphCaption']);

/**
 * Paragraph を整形。子を文書の順に出す。
 * - 1項のみ → "（項本文）"
 * - 号は 1 号 1 行（`formatProvisionLines()`）で、その下のイ・ロ・ハは箇条書き
 * - 項の直下の表（所得税法 89 条 1 項の税率表など）は Markdown の表
 * - それ以外の子（`List` など）は文字列を連結して 1 行
 */
function formatParagraph(paragraph: LawNode, withNum = true): string {
  const paragraphNum = paragraph.attr?.Num ?? '';

  const lines: string[] = [];
  // 項番号は 1 のみのとき表示しない（条文単独の場合）。前文の段落には付けない（SPEC-EGOV-GET-LAW-044）
  if (withNum && paragraphNum && paragraphNum !== '1') {
    lines.push(`**第${paragraphNum}項**`);
  }

  for (const child of paragraph.children ?? []) {
    if (typeof child !== 'object' || PARAGRAPH_SKIP_TAGS.has(child.tag)) continue;
    if (child.tag === 'ParagraphSentence') {
      const text = formatSentenceText(child);
      if (text) lines.push(text);
    } else if (child.tag === 'Item') {
      lines.push(...formatProvisionLines(child));
    } else if (child.tag === 'TableStruct') {
      lines.push(...formatTableStructLines(child));
    } else {
      const text = extractText(child).trim();
      if (text) lines.push(text);
    }
  }
  return joinLines(lines);
}

/** 行を改行でつなぎ、表の前後に入れた空行が 2 行以上続かないようにし、先頭と末尾の空行を落とす */
function joinLines(lines: string[]): string {
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');
}

/** Column（号の見出し語と定義文など）の区切り。e-Gov 法令検索の画面表示と同じ全角空白 */
const COLUMN_SEPARATOR = '\u3000';

/** Subitem1〜Subitem10 */
const SUBITEM_TAG = /^Subitem\d+$/;

/**
 * 本文ノード（ParagraphSentence / ItemSentence / Subitem1Sentence …）を 1 行の文字列にする。
 * Column が並ぶときは全角空白で区切る。Sentence だけのとき（本文とただし書など）は区切らない。
 */
function formatSentenceText(node: LawNode): string {
  const columns = findChildrenByTag(node, 'Column');
  if (columns.length > 0) {
    return columns
      .map((c) => extractText(c).trim())
      .filter(Boolean)
      .join(COLUMN_SEPARATOR);
  }
  return extractText(node).trim();
}

/**
 * 号（Item）または Subitem1〜10 を行の配列にする。
 *
 * - 1 行目: 見出し（`ItemTitle` / `Subitem1Title` …）+ 半角空白 + 本文
 *   - `ItemTitle` が無い号は `Num` を表示用にして使う（"8_2" → "8の2"）
 * - `Subitem1`〜: 改行して Markdown の箇条書きにする（深さ 1 は `- `、深さ 2 は `  - `）
 * - `TableStruct`: Markdown の表（`formatTableStructLines()`）。箇条書きの中では字下げする
 * - それ以外の子（`List` など）: 文字列を連結して 1 行にする
 *
 * @param depth 0 = 号、1 = Subitem1、2 = Subitem2 …
 */
export function formatProvisionLines(node: LawNode, depth = 0): string[] {
  const titleNode = findChildByTag(node, `${node.tag}Title`);
  const sentenceNode = findChildByTag(node, `${node.tag}Sentence`);
  let title = titleNode ? extractText(titleNode).trim() : '';
  const num = node.attr?.Num;
  if (!title && node.tag === 'Item' && num) {
    title = fromEgovArticleNum(num);
  }
  const sentence = sentenceNode ? formatSentenceText(sentenceNode) : '';
  const bullet = depth === 0 ? '' : `${'  '.repeat(depth - 1)}- `;
  const lines = [bullet + [title, sentence].filter(Boolean).join(' ')];

  // 箇条書きの項目の続きとして読まれる字下げ（深さ 0 では字下げしない）
  const continuation = '  '.repeat(depth);
  for (const child of node.children ?? []) {
    if (typeof child !== 'object' || child === titleNode || child === sentenceNode) continue;
    if (SUBITEM_TAG.test(child.tag)) {
      lines.push(...formatProvisionLines(child, depth + 1));
    } else if (child.tag === 'TableStruct') {
      lines.push(...formatTableStructLines(child).map((l) => (l ? continuation + l : l)));
    } else {
      const text = extractText(child).trim();
      if (text) lines.push(continuation + text);
    }
  }
  return lines;
}

/**
 * 表（TableStruct）を Markdown の表の行の配列にする。前後に空行を入れる。
 *
 * - `TableStructTitle` は表の前の行に出す
 * - `TableHeaderRow` があれば 1 行目を Markdown の見出し行にする。無ければ見出し行は空欄にする
 *   （法令の表の多くは見出し行を持たず、1 行目もデータなので、1 行目を見出しに流用しない）
 * - `rowspan` / `colspan` で結合されたセルは、結合先を空欄にして列をそろえる
 * - セルの中の `|` は `\|` にする
 * - `Remarks`（備考）は表の後の行に出す
 */
export function formatTableStructLines(tableStruct: LawNode): string[] {
  const lines: string[] = [''];
  const title = findChildByTag(tableStruct, 'TableStructTitle');
  if (title) {
    const text = extractText(title).trim();
    if (text) lines.push(text, '');
  }
  for (const child of tableStruct.children ?? []) {
    if (typeof child !== 'object') continue;
    if (child.tag === 'Table') {
      lines.push(...formatTableLines(child), '');
    } else if (child.tag === 'Remarks') {
      lines.push(...formatRemarksLines(child), '');
    }
  }
  return lines;
}

/** Table を Markdown の表にする（空行は含めない） */
function formatTableLines(table: LawNode): string[] {
  const rows = (table.children ?? []).filter(
    (c): c is LawNode =>
      typeof c === 'object' && (c.tag === 'TableHeaderRow' || c.tag === 'TableRow')
  );
  if (rows.length === 0) return [];

  // rowspan / colspan を展開した格子。結合先は空欄
  const grid: string[][] = [];
  const occupied: boolean[][] = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    grid[r] ??= [];
    occupied[r] ??= [];
    let c = 0;
    for (const cell of row.children ?? []) {
      if (typeof cell !== 'object') continue;
      while (occupied[r][c]) c++;
      const rowspan = Math.max(1, Number(cell.attr?.rowspan) || 1);
      const colspan = Math.max(1, Number(cell.attr?.colspan) || 1);
      for (let dr = 0; dr < rowspan && r + dr < rows.length; dr++) {
        grid[r + dr] ??= [];
        occupied[r + dr] ??= [];
        for (let dc = 0; dc < colspan; dc++) {
          occupied[r + dr][c + dc] = true;
          grid[r + dr][c + dc] = dr === 0 && dc === 0 ? formatCellText(cell) : '';
        }
      }
      c += colspan;
    }
  }

  const width = Math.max(...grid.map((g) => g.length));
  const toRow = (cells: string[]) =>
    `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`;
  const hasHeader = rows[0].tag === 'TableHeaderRow';
  const header = hasHeader ? grid[0] : [];
  const body = hasHeader ? grid.slice(1) : grid;
  return [
    toRow(header),
    `| ${Array.from({ length: width }, () => '---').join(' | ')} |`,
    ...body.map(toRow),
  ];
}

/** セル（TableColumn / TableHeaderColumn）の文字列。子（Sentence など）は半角空白でつなぐ */
function formatCellText(cell: LawNode): string {
  const parts = (cell.children ?? []).map((c) => extractText(c).trim()).filter(Boolean);
  return parts.join(' ').replace(/\|/g, '\\|');
}

/** Remarks（備考）を行の配列にする。1 行目は RemarksLabel + 本文、号があれば続ける */
function formatRemarksLines(remarks: LawNode): string[] {
  const label = findChildByTag(remarks, 'RemarksLabel');
  const head: string[] = [];
  if (label) head.push(extractText(label).trim());
  const lines: string[] = [];
  for (const child of remarks.children ?? []) {
    if (typeof child !== 'object' || child === label) continue;
    if (child.tag === 'Item') {
      lines.push(...formatProvisionLines(child));
    } else {
      const text = extractText(child).trim();
      if (text) head.push(text);
    }
  }
  const first = head.filter(Boolean).join(' ');
  return first ? [first, ...lines] : lines;
}

/**
 * TOC を Markdown に整形。
 *
 * 附則を渡したときは「## 本則」と「## 附則」の 2 節に分ける。附則が無い法令
 * （または附則を返さないとき）は見出しを付けず、条の箇条書きだけを書く。
 */
export function formatTocMarkdown(opts: {
  lawTitle: string;
  lawId: string;
  toc: TocNode[];
  /** 附則の目次（#24）。空配列・省略のときは本則だけを書く */
  supplProvisions?: SupplProvisionToc[];
  /** 前文がある法令なら true。目次の最初に `- 前文` の行を置く（SPEC-EGOV-GET-TOC-031・SPEC-EGOV-GET-LAW-046） */
  hasPreamble?: boolean;
  /** 附則の中の条まで返すとき（get_toc の suppl: "full"）。別表類の行も書く */
  supplFull?: boolean;
  retrievedAt: string;
  at?: string;
}): string {
  const { lawTitle, lawId, toc, retrievedAt, at } = opts;
  const suppl = opts.supplProvisions ?? [];
  const lines = [`# ${lawTitle} — 目次`, ''];
  if (opts.hasPreamble) {
    // ## 本則 の節があるときはその見出しの前、無いときは本則の箇条書きの前
    lines.push('- 前文');
    if (suppl.length > 0) lines.push('');
  }
  if (suppl.length > 0) lines.push('## 本則', '');
  for (const node of toc) {
    appendTocLines(lines, node, 0);
  }
  if (suppl.length > 0) {
    const articleTotal = suppl.reduce((a, s) => a + s.article_count, 0);
    lines.push('', `## 附則（${suppl.length} 本・条 ${articleTotal} 件）`, '');
    for (const s of suppl) {
      lines.push(`- ${formatSupplProvisionHeading(s)}`);
      for (const c of s.children) {
        appendTocLines(lines, c, 1);
      }
      // 中の条を返すとき（suppl: "full"）だけ、条の行の後に別表類の行を書く（SPEC-EGOV-GET-TOC-032）
      if (opts.supplFull) {
        for (const a of s.appendices ?? []) {
          const title = formatAppendixTitle(a);
          lines.push(`  - 別表(${a.index})${title ? ` ${title}` : ''}`);
        }
      }
    }
  }
  lines.push('', '---', '出典：e-Gov法令検索（デジタル庁）');
  lines.push(`URL: ${EGOV_API.publicLawUrl(lawId)}`);
  if (at) lines.push(`時点: ${at}`);
  lines.push(`取得日時: ${retrievedAt}`);
  return lines.join('\n');
}

/**
 * 附則 1 本の呼び名を作る（条数を含まない）。範囲取得（`get_law_range`）の見出しにも使う。
 *
 * ```
 * 附則(1) 制定時（抄）
 * 附則(2) 平成元年六月二八日法律第三九号（抄）
 * ```
 */
export function formatSupplProvisionLabel(s: SupplProvisionToc): string {
  const source = s.amend_law_num ?? '制定時';
  return `${s.label}(${s.index}) ${source}${s.extract ? '（抄）' : ''}`;
}

/**
 * 附則 1 本の目次の見出し行を作る（呼び名 + 条数）。
 *
 * ```
 * 附則(1) 制定時（抄） — 条 6 件
 * 附則(2) 平成元年六月二八日法律第三九号（抄） — 条 2 件
 * 附則(7) 平成二年六月二二日法律第三六号（抄） — 項のみ
 * ```
 */
export function formatSupplProvisionHeading(s: SupplProvisionToc): string {
  const size = s.paragraph_only ? '項のみ' : `条 ${s.article_count} 件`;
  // 別表類を数えていない呼び出し（appendices の無い SupplProvisionToc）では何も足さない
  const appendixCount = s.appendices?.length ?? 0;
  const appendices = appendixCount > 0 ? `・別表など ${appendixCount} 件` : '';
  const title = s.amend_law_title ? ` ／ 改正法: ${s.amend_law_title}` : '';
  return `${formatSupplProvisionLabel(s)} — ${size}${appendices}${title}`;
}

function appendTocLines(lines: string[], node: TocNode, depth: number): void {
  const indent = '  '.repeat(depth);
  if (node.tag === 'Article') {
    const label = node.num ? formatArticleLabel(node.num) : node.title;
    const captionPart = node.caption ? ` ${node.caption}` : '';
    lines.push(`${indent}- ${label}${captionPart}`);
  } else {
    lines.push(`${indent}- ${node.title}`);
    for (const c of node.children) {
      appendTocLines(lines, c, depth + 1);
    }
  }
}

// ========================================
// #22: 章・節単位の範囲取得（v0.14.0）
// ========================================

/**
 * 範囲取得で 1 条を Markdown の節にする。
 *
 * ```
 * ## 第521条
 * （契約の締結及び内容の自由）
 * （本文）
 * ```
 *
 * 条ごとに文字数を数えて上限で打ち切れるようにするため、条 1 件だけを整形する
 * （範囲全体の組み立ては `formatRangeMarkdown()`）。
 */
export function formatRangeArticleSection(article: LawNode): string {
  const label = formatArticleLabel(article.attr?.Num ?? '');
  const caption = getArticleCaption(article);
  const lines = [`## ${label}`];
  if (caption) lines.push(caption);
  lines.push('', formatArticleBody(article));
  return joinLines(lines);
}

/**
 * 範囲取得の応答本文を組み立てる。
 *
 * 見出しは `# 民法 第三編　債権 第二章　契約`（附則なら `# 民法 附則(12) …`）。
 * 出典の前に、何をどこまで返したかの 1 行（`rangeNote`）を置く。
 */
export function formatRangeMarkdown(opts: {
  lawTitle: string;
  lawId: string;
  /** 範囲の見出しの連なり。上位から並べる */
  titles: string[];
  /** `formatRangeArticleSection()` で整形した条の節 */
  sections: string[];
  /** 何をどこまで返したかの 1 行 */
  rangeNote: string;
  retrievedAt: string;
  at?: string;
}): string {
  const { lawTitle, lawId, titles, sections, rangeNote, retrievedAt, at } = opts;
  const heading = [lawTitle, ...titles].filter(Boolean).join(' ');
  const lines = [`# ${heading}`, ''];
  lines.push(sections.join('\n\n'));
  lines.push('', '---', rangeNote, '出典：e-Gov法令検索（デジタル庁）');
  lines.push(`URL: ${EGOV_API.publicLawUrl(lawId)}`);
  if (at) lines.push(`時点: ${at}`);
  lines.push(`取得日時: ${retrievedAt}`);
  return lines.join('\n');
}
