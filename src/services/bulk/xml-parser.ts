/**
 * 法令 XML パーサ — Phase 2-3
 *
 * e-Gov 法令標準 XML を `ParsedLaw` に変換する。bulk DL zip 内の各 XML を
 * ingester で読んで articles テーブルに格納する。
 *
 * XML 構造 (PHASE2-SPIKE-FOLLOWUP.md §3-2):
 *
 *   Law (root, attrs: Era, Year, Num, LawType, PromulgateMonth, PromulgateDay)
 *   ├── LawNum                                  「昭和四十六年法律第三十四号」
 *   └── LawBody
 *       ├── LawTitle (attrs: Kana, Abbrev, AbbrevKana)
 *       ├── EnactStatement                      制定文 (旧法に多い)
 *       ├── TOC                                  目次 (検索ノイズなので除外)
 *       ├── MainProvision
 *       │   ├── Part (Num) > PartTitle > Chapter (編 — 民法・会社法 等)
 *       │   ├── Chapter (Num) > ChapterTitle > Section / Article
 *       │   ├── Section (Num) > SectionTitle > Subsection / Article
 *       │   ├── Subsection / Division
 *       │   └── Article (Num) > ArticleCaption + ArticleTitle + Paragraph[]
 *       │       └── Paragraph (Num) > ParagraphNum + ParagraphSentence > Sentence + Item[]
 *       │           └── Item (Num) > ItemTitle + ItemSentence > Sentence + Subitem[]
 *       ├── Preamble > Paragraph[]              前文 (日本国憲法など)
 *       ├── SupplProvision (Num)                附則。配下にも Article がある
 *       │   └── SupplProvisionAppdxTable / SupplProvisionAppdxStyle / SupplProvisionAppdx  附則の別表・様式・付録
 *       └── AppdxTable / AppdxNote / AppdxFig / AppdxStyle / AppdxFormat / Appdx  別表・別記・書式・付録
 *
 * 設計判断 (PHASE2-DESIGN.md §5.3-5.5):
 *  - TOC は body に含めない (重複ノイズになる)
 *  - 本則 (MainProvision) と附則 (SupplProvision) の Article は同じ articles テーブルに格納
 *    - 附則 article_num は `Suppl{idx}_{原 Num}` 形式 (例: `Suppl1_1`)
 *  - 別表 (AppdxTable / AppdxNote / AppdxFig / AppdxStyle) は article_num=`Appendix{idx}` で格納。
 *    書式 (AppdxFormat) と付録 (Appdx) はその番号の続き (v0.22.0。SPEC-EGOV-CLI-BULK-DOWNLOAD-038)
 *  - 前文 (Preamble) は article_num=`Preamble` の 1 行 (v0.22.0。SPEC-EGOV-CLI-BULK-DOWNLOAD-036)
 *  - 附則の別表・様式・付録は article_num=`Suppl{idx}_Appendix{m}` (v0.22.0。SPEC-EGOV-CLI-BULK-DOWNLOAD-037)
 *  - chapter_path は walk 中に蓄積した Title を半角空白で連結 (例: `第一章　総則 第一節　目的`)
 *  - body_raw は ArticleCaption / ArticleTitle を除く全テキストを連結 (改行は Paragraph 境界)
 *
 * 文の途中の要素 (v0.21.1。SPEC-EGOV-CLI-BULK-DOWNLOAD-034・035、#124):
 *  - fast-xml-parser は、字と要素が混ざった文（`正犯を<Ruby>幇<Rt>ほう</Rt></Ruby>助した者`）を
 *    要素ごとのキーと残りの字（`#text`）に分けるので、要素が文のどこにあったかが残らない。
 *    そのため、解析の前に `flattenInlineElements()` で XML 文字列から囲みを外しておく
 *  - 読みと傍点の Rt（ひらがな・カタカナ・ー・ヽ・・ だけ）は中身ごと捨てる。
 *    それ以外の Rt（化合物名の肩付きの数字など）は、囲みだけを外して字のすぐ後ろに残す
 *  - Ruby / Sup / Sub / Line は囲みだけを外す
 *  - ArithFormula は、親が Sentence で、中が字と図（Fig）だけのときに囲みを外す
 *
 * 要素の並び (v0.22.1。SPEC-EGOV-CLI-BULK-DOWNLOAD-040、#134):
 *  - XML は fast-xml-parser の `preserveOrder: true` で、文書の並びを保った木（`XmlNode`）として読む。
 *    本文の字は、その木の子を XML に書かれた順にたどって集める。号と表が交互に並ぶ別表や、
 *    文の途中の引用（QuoteStruct）も、XML の順のまま本文に入る
 *  - 並びを保たない読み方（0.22.0 まで）は、同じ親の下の子を要素の種類ごとにまとめ、親のすぐ下の字を
 *    子の要素の字の後ろに置いていた
 *  - 改行を入れる位置、本文から除く字、行の切り出しと行の番号の振り方は 0.22.0 と同じ。
 *    行を切り出す順（編章節 → 条、別表の種類の順）も変えない
 *  - `flattenInlineElements()` は今までどおり解析の前に当てる（字の扱いの規則は並びと別のため）
 */

import { XMLParser } from 'fast-xml-parser';
import { isReadingOrEmphasisRt } from '../../utils/ruby.js';

/** パース後の法令メタ */
export interface ParsedLaw {
  /** Law 属性 LawType (`Act` | `CabinetOrder` | `Rule` | etc) */
  law_type: string;
  /** LawNum テキスト (例: `昭和四十六年法律第三十四号`) */
  law_num: string;
  /** LawTitle テキスト */
  law_title: string;
  /** LawTitle Kana 属性 (空文字なら null) */
  law_title_kana: string | null;
  /** LawTitle Abbrev 属性 (空文字なら null) */
  abbrev: string | null;
  /** Law Era 属性 (`Showa` | `Heisei` | `Reiwa` | `Meiji` | etc) */
  era: string | null;
  /** Law Year 属性 (例: `46` for 昭和46年) */
  year: string | null;
  /** Law PromulgateMonth + PromulgateDay (zero-padded) */
  promulgate_month: string | null;
  promulgate_day: string | null;
  /** EnactStatement テキスト (制定文。旧法に多い、なければ null) */
  enact_statement: string | null;
  /** 本則 + 附則 + 別表をまとめた articles 配列 (DB に 1 行ずつ INSERT する) */
  articles: ParsedArticle[];
}

/** parsedLaw.articles の各要素 */
export interface ParsedArticle {
  /**
   * Article 識別子。
   * - 本則: Article@Num の値そのまま (例: `1`, `12_2` (12 条の 2))
   * - 条を持たず段落だけの本則: `MainProvision`（段落の文を改行でつないだ 1 行。SPEC-EGOV-CLI-BULK-DOWNLOAD-027）
   * - 前文: `Preamble`（SPEC-EGOV-CLI-BULK-DOWNLOAD-036）
   * - 附則: `Suppl{idx}_{Num}` (例: `Suppl1_1`)
   * - 附則の別表・様式・付録: `Suppl{idx}_Appendix{m}`（SPEC-EGOV-CLI-BULK-DOWNLOAD-037）
   * - 別表: `Appendix{idx}` (`AppdxTable` / `AppdxNote` / `AppdxFig` / `AppdxStyle` / `AppdxFormat` / `Appdx` をまとめて)
   */
  article_num: string;
  /** ArticleCaption テキスト or 別表タイトル (空文字 → null) */
  caption: string | null;
  /** Part > Chapter > Section > Subsection > Division を連結したパス (空可。段落だけの本則は null) */
  chapter_path: string | null;
  /** Article 内の全テキスト (Caption / Title 除く) を連結したもの */
  body_raw: string;
}

/** XML パースのエラー */
export class XmlParseError extends Error {
  constructor(message: string) {
    super(`XML parse error: ${message}`);
    this.name = 'XmlParseError';
  }
}

/**
 * 文書の並びを保った XML の要素（SPEC-EGOV-CLI-BULK-DOWNLOAD-040）。
 * `children` は子の要素と字を XML に書かれた順に持つ。字は前後の空白を除いたもの（空なら持たない）
 */
interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlChild[];
}

type XmlChild = XmlNode | string;

/** fast-xml-parser の `preserveOrder: true` の出力の 1 項目（`{ タグ: 子の配列, ':@': 属性 }` か `{ '#text': 字 }`） */
type OrderedEntry = Record<string, unknown>;

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  preserveOrder: true,
  parseTagValue: false, // 数字タグも文字列のまま (例: <ArticleTitle>第一条</ArticleTitle>)
  parseAttributeValue: false,
});

/** 中が字だけの `Rt` */
const RT_ELEMENT = /<Rt>([^<]*)<\/Rt>/g;
/** 囲みだけを外す要素のタグ（`SupplProvision`・`Subitem1` などの長い名前には当たらない） */
const INLINE_WRAPPER_TAG = /<\/?(?:Ruby|Rt|Sup|Sub|Line)(?:\s[^>]*)?\/?>/g;
/** 開始タグ・終了タグ・空要素タグ（`<?xml …?>` と `<!-- … -->` には当たらない） */
const ANY_TAG = /<(\/?)([A-Za-z][A-Za-z0-9]*)(?:\s[^>]*?)?(\/?)>/g;
/** 字と図（`<Fig …/>`）だけ */
const TEXT_AND_FIG_ONLY = /^(?:[^<]|<Fig(?:\s[^>]*?)?\/>)*$/;
const ARITH_FORMULA_CLOSE = '</ArithFormula>';

/**
 * 文の途中の要素の字を、XML に書かれた位置に残すために、解析の前に囲みを外す
 * （SPEC-EGOV-CLI-BULK-DOWNLOAD-034・035）。
 *
 * - 読みと傍点の `Rt` は中身ごと除く。それ以外の `Rt` は中身を字のすぐ後ろに残す
 * - `Ruby`・`Sup`・`Sub`・`Line` は囲みだけを外す
 * - `Sentence` のすぐ下の `ArithFormula` は、中が字と図だけのときに囲みを外す
 */
export function flattenInlineElements(xml: string): string {
  const withoutReadings = xml.replace(RT_ELEMENT, (_whole, inner: string) =>
    isReadingOrEmphasisRt(inner) ? '' : inner
  );
  return unwrapSentenceFormulas(withoutReadings.replace(INLINE_WRAPPER_TAG, ''));
}

/**
 * `Sentence` のすぐ下にあり、中が字と図だけの `ArithFormula` の囲みを外す。
 * 中の前後の空白と改行は落とす。ほかの親の下の数式と、中に文・一覧・表を持つ数式はそのまま残す。
 */
function unwrapSentenceFormulas(xml: string): string {
  if (!xml.includes('<ArithFormula')) return xml;
  const parents: string[] = [];
  let out = '';
  let copiedUntil = 0;
  ANY_TAG.lastIndex = 0;
  for (let m = ANY_TAG.exec(xml); m !== null; m = ANY_TAG.exec(xml)) {
    const [, closing, name, selfClosing] = m;
    if (closing) {
      parents.pop();
      continue;
    }
    if (selfClosing) continue;
    if (name === 'ArithFormula' && parents[parents.length - 1] === 'Sentence') {
      const innerStart = ANY_TAG.lastIndex;
      const innerEnd = xml.indexOf(ARITH_FORMULA_CLOSE, innerStart);
      if (innerEnd >= 0) {
        const inner = xml.slice(innerStart, innerEnd);
        if (TEXT_AND_FIG_ONLY.test(inner)) {
          out += `${xml.slice(copiedUntil, m.index)}${inner.trim()}`;
          copiedUntil = innerEnd + ARITH_FORMULA_CLOSE.length;
          ANY_TAG.lastIndex = copiedUntil;
          continue;
        }
      }
    }
    parents.push(name);
  }
  return `${out}${xml.slice(copiedUntil)}`;
}

/**
 * 法令標準 XML をパースして ParsedLaw を返す。
 *
 * @throws XmlParseError ルート要素が <Law> でない、LawBody がない、等の場合
 */
export function parseLawXml(xml: string): ParsedLaw {
  let roots: XmlChild[];
  try {
    roots = toXmlChildren(xmlParser.parse(flattenInlineElements(xml)) as unknown);
  } catch (err) {
    throw new XmlParseError(`fast-xml-parser に失敗: ${(err as Error).message}`);
  }

  const law = firstChild(roots, 'Law');
  if (!law) throw new XmlParseError('ルート要素 <Law> が見つかりません');

  const lawBody = firstChild(law.children, 'LawBody');
  if (!lawBody) throw new XmlParseError('<LawBody> が見つかりません');

  const titleNode = firstChild(lawBody.children, 'LawTitle');
  const law_title = textOfNamed(lawBody, 'LawTitle').trim();
  const law_title_kana = strOrNull(titleNode?.attrs.Kana);
  const abbrev = strOrNull(titleNode?.attrs.Abbrev);

  const law_num = textOfNamed(law, 'LawNum').trim();
  if (!law_num) throw new XmlParseError('<LawNum> が空、または見つかりません');

  const articles: ParsedArticle[] = [];

  // 前文（SPEC-EGOV-CLI-BULK-DOWNLOAD-036）。段落の文を改行でつないで 1 行にする。字が無ければ作らない
  const preambleBody = paragraphsText(childrenNamed(lawBody, 'Preamble'));
  if (preambleBody) {
    articles.push({
      article_num: 'Preamble',
      caption: null,
      chapter_path: '前文',
      body_raw: preambleBody,
    });
  }

  // 本則
  const main = firstChild(lawBody.children, 'MainProvision');
  if (main) {
    const before = articles.length;
    walkArticles(main, [], articles, '');
    // 条を持たず段落だけの本則（改暦ノ布告など）は、段落の文を改行でつないで 1 行にする
    // （SPEC-EGOV-CLI-BULK-DOWNLOAD-027）。条が 1 つでもあればこの行は作らない
    const mainParagraphs = childrenNamed(main, 'Paragraph');
    if (articles.length === before && mainParagraphs.length > 0) {
      const mainBody = mainParagraphs
        .map((p) => textOf(p).trim())
        .filter(Boolean)
        .join('\n');
      if (mainBody) {
        articles.push({
          article_num: 'MainProvision',
          caption: null,
          chapter_path: null,
          body_raw: mainBody,
        });
      }
    }
  }

  // 附則 (複数ある場合あり)
  const supplProvisions = childrenNamed(lawBody, 'SupplProvision');
  for (let i = 0; i < supplProvisions.length; i++) {
    const suppl = supplProvisions[i];
    const supplLabel = textOfNamed(suppl, 'SupplProvisionLabel').trim() || `附則${i + 1}`;
    const beforeArticles = articles.length;
    walkArticles(suppl, [supplLabel], articles, `Suppl${i + 1}_`);
    // 附則に条があるかは、この附則で walkArticles が足した行の数で決める。
    // 附則の別表の行（`Suppl<i>_Appendix<m>`）は数えない（SPEC-EGOV-CLI-BULK-DOWNLOAD-037）
    const hasArticleInThisSuppl = articles.length > beforeArticles;

    // SupplProvision 直下の Paragraph も「附則本文」として article 1 件にまとめる
    const supplParagraphs = childrenNamed(suppl, 'Paragraph');
    if (supplParagraphs.length > 0) {
      const supplBody = supplParagraphs
        .map((p) => textOf(p))
        .filter(Boolean)
        .join('\n');
      if (supplBody) {
        // Article が 1 つも下にぶら下がっていない場合のみ追加 (重複回避)
        if (!hasArticleInThisSuppl) {
          // 条の見出しの列は NULL。附則の見出しは chapter_path に置く（SPEC-EGOV-CLI-BULK-DOWNLOAD-012。#101）
          articles.push({
            article_num: `Suppl${i + 1}_intro`,
            caption: null,
            chapter_path: supplLabel,
            body_raw: supplBody,
          });
        }
      }
    }

    // 附則の別表・様式・付録（SPEC-EGOV-CLI-BULK-DOWNLOAD-037）
    appendSupplAppendices(suppl, supplLabel, `Suppl${i + 1}_`, articles);
  }

  // 別表
  appendAppendices(lawBody, articles);

  const enactStatements = childrenNamed(lawBody, 'EnactStatement');
  return {
    law_type: law.attrs.LawType ?? '',
    law_num,
    law_title,
    law_title_kana,
    abbrev,
    era: strOrNull(law.attrs.Era),
    year: strOrNull(law.attrs.Year),
    promulgate_month: strOrNull(law.attrs.PromulgateMonth),
    promulgate_day: strOrNull(law.attrs.PromulgateDay),
    enact_statement: strOrNull(enactStatements.map(textOf).join('')),
    articles,
  };
}

/**
 * Part / Chapter / Section / Subsection / Division を再帰的に降りて Article を articles に詰める。
 * MainProvision 直下に Article が直接ぶら下がっているケースも扱う (旧法に多い)。
 *
 * 行を切り出す順は 0.22.0 と同じ（編 → 章 → 節 → 款 → 目 の種類ごとに降り、その後にこの階層の直下の条）
 */
function walkArticles(
  node: XmlNode,
  pathStack: string[],
  out: ParsedArticle[],
  numPrefix: string
): void {
  // 階層タグ → タイトルタグの対応
  const HIERARCHY: Array<readonly [string, string]> = [
    ['Part', 'PartTitle'], // 編 (民法・会社法・刑法 など大規模法令)。v0.5.1 で対応
    ['Chapter', 'ChapterTitle'],
    ['Section', 'SectionTitle'],
    ['Subsection', 'SubsectionTitle'],
    ['Division', 'DivisionTitle'],
  ];

  for (const [tag, titleTag] of HIERARCHY) {
    for (const child of childrenNamed(node, tag)) {
      const title = textOfNamed(child, titleTag).trim();
      const newStack = title ? [...pathStack, title] : pathStack;
      walkArticles(child, newStack, out, numPrefix);
    }
  }

  // この階層の直下に Article がある場合
  for (const a of childrenNamed(node, 'Article')) {
    const num = (a.attrs.Num ?? '').trim();
    if (!num) continue;
    const caption = textOfNamed(a, 'ArticleCaption').trim();
    const body = extractArticleBody(a);
    out.push({
      article_num: `${numPrefix}${num}`,
      caption: caption || null,
      chapter_path: pathStack.join(' '),
      body_raw: body,
    });
  }
}

/**
 * Article から body_raw を抽出。ArticleCaption / ArticleTitle は除外。
 * Paragraph 1 つを 1 行にし、行は XML の順に並べる（SPEC-EGOV-CLI-BULK-DOWNLOAD-040）。
 * 項でない子（SupplNote など）は、同じ種類の要素が続く間を 1 行にまとめる（0.22.0 の行と同じ字にするため）。
 * 条のすぐ下の字は、その位置の 1 行にする
 */
function extractArticleBody(article: XmlNode): string {
  const lines: string[] = [];
  let run: { tag: string; text: string } | null = null;
  const flush = (): void => {
    if (run) {
      const text = run.text.trim();
      if (text) lines.push(text);
      run = null;
    }
  };
  for (const child of article.children) {
    if (typeof child === 'string') {
      flush();
      const text = child.trim();
      if (text) lines.push(text);
      continue;
    }
    if (child.tag === 'ArticleCaption' || child.tag === 'ArticleTitle') {
      flush();
      continue;
    }
    if (child.tag === 'Paragraph') {
      flush();
      const t = textOf(child).trim();
      if (t) lines.push(t);
      continue;
    }
    if (run && run.tag === child.tag) {
      run.text += textOf(child);
    } else {
      flush();
      run = { tag: child.tag, text: textOf(child) };
    }
  }
  flush();
  return lines.join('\n');
}

/**
 * 段落（`Paragraph`）を持つ要素の配列から、段落の文を改行でつないだ字を返す（前文用）。
 * 字の無い段落は飛ばす
 */
function paragraphsText(nodes: XmlNode[]): string {
  const lines: string[] = [];
  for (const node of nodes) {
    for (const p of childrenNamed(node, 'Paragraph')) {
      const t = textOf(p).trim();
      if (t) lines.push(t);
    }
  }
  return lines.join('\n');
}

/**
 * AppdxTable / AppdxNote / AppdxFig / AppdxStyle をまとめて articles に追加し、
 * その番号の続きに AppdxFormat（書式）/ Appdx（付録）を追加する。
 * article_num は `Appendix{連番}` (種別跨ぎで通し番号)。
 *
 * 書式と付録（SPEC-EGOV-CLI-BULK-DOWNLOAD-038）は、題も本文も空なら行にしない（番号には数える）。
 * 別表・別記・別図・様式は、今までどおり空でも行にする（0.21.2 までの行を変えないため）
 */
function appendAppendices(lawBody: XmlNode, out: ParsedArticle[]): void {
  let idx = 0;
  const APPDX_TYPES: Array<readonly [string, string, boolean]> = [
    ['AppdxTable', 'AppdxTableTitle', false],
    ['AppdxNote', 'AppdxNoteTitle', false],
    ['AppdxFig', 'AppdxFigTitle', false],
    ['AppdxStyle', 'AppdxStyleTitle', false],
    ['AppdxFormat', 'AppdxFormatTitle', true],
    ['Appdx', 'ArithFormulaNum', true],
  ];
  for (const [tag, titleTag, skipEmpty] of APPDX_TYPES) {
    for (const node of childrenNamed(lawBody, tag)) {
      idx++;
      const title = textOfNamed(node, titleTag).trim();
      // タイトルだけ除いた body
      const body = textOfExcept(node, titleTag).trim();
      if (skipEmpty && !title && !body) continue;
      out.push({
        article_num: `Appendix${idx}`,
        caption: title || null,
        chapter_path: title || '別表',
        body_raw: body,
      });
    }
  }
}

/**
 * 附則の別表（SupplProvisionAppdxTable）・様式（SupplProvisionAppdxStyle）・付録（SupplProvisionAppdx）を
 * articles に追加する（SPEC-EGOV-CLI-BULK-DOWNLOAD-037）。
 *
 * article_num は `Suppl{附則の順番}_Appendix{附則の中での番号}`。番号は 別表 → 様式 → 付録 の順の通し番号。
 * `get_toc` の `suppl_provisions[].appendices[].index` と `get_law` の `appendix` が同じ番号を使うため
 * （SPEC-EGOV-GET-TOC-032）、XML で交互に並んでいても、この順で数える。
 * 題も本文も空の要素は行にしない（番号には数える）。編章節の見出しは附則の見出し
 */
function appendSupplAppendices(
  suppl: XmlNode,
  supplLabel: string,
  numPrefix: string,
  out: ParsedArticle[]
): void {
  let idx = 0;
  const SUPPL_APPDX_TYPES: Array<readonly [string, string]> = [
    ['SupplProvisionAppdxTable', 'SupplProvisionAppdxTableTitle'],
    ['SupplProvisionAppdxStyle', 'SupplProvisionAppdxStyleTitle'],
    ['SupplProvisionAppdx', 'ArithFormulaNum'],
  ];
  for (const [tag, titleTag] of SUPPL_APPDX_TYPES) {
    for (const node of childrenNamed(suppl, tag)) {
      idx++;
      const title = textOfNamed(node, titleTag).trim();
      const body = textOfExcept(node, titleTag).trim();
      if (!title && !body) continue;
      out.push({
        article_num: `${numPrefix}Appendix${idx}`,
        caption: title || null,
        chapter_path: supplLabel,
        body_raw: body,
      });
    }
  }
}

/**
 * fast-xml-parser の `preserveOrder: true` の出力を `XmlChild` の配列にする。
 * 属性は `':@'` の下の `@_<名前>` から取る。`?xml` などの処理命令は要素として残る（使わない）
 */
function toXmlChildren(entries: unknown): XmlChild[] {
  if (!Array.isArray(entries)) return [];
  const out: XmlChild[] = [];
  for (const entry of entries as OrderedEntry[]) {
    if (entry == null || typeof entry !== 'object') continue;
    if ('#text' in entry) {
      const text = String(entry['#text']);
      if (text) out.push(text);
      continue;
    }
    const tag = Object.keys(entry).find((k) => k !== ':@');
    if (!tag) continue;
    const attrs: Record<string, string> = {};
    const rawAttrs = entry[':@'];
    if (rawAttrs && typeof rawAttrs === 'object') {
      for (const [k, v] of Object.entries(rawAttrs as Record<string, unknown>)) {
        if (k.startsWith('@_') && typeof v === 'string') attrs[k.slice(2)] = v;
      }
    }
    out.push({ tag, attrs, children: toXmlChildren(entry[tag]) });
  }
  return out;
}

/** 子の中で、名前が tag の最初の要素 */
function firstChild(children: XmlChild[], tag: string): XmlNode | undefined {
  for (const c of children) {
    if (typeof c !== 'string' && c.tag === tag) return c;
  }
  return undefined;
}

/** すぐ下の子のうち、名前が tag の要素（XML の順） */
function childrenNamed(node: XmlNode, tag: string): XmlNode[] {
  const out: XmlNode[] = [];
  for (const c of node.children) {
    if (typeof c !== 'string' && c.tag === tag) out.push(c);
  }
  return out;
}

/** 要素の中の字を、XML に書かれた順につなぐ（属性は含めない。SPEC-EGOV-CLI-BULK-DOWNLOAD-040） */
function textOf(node: XmlChild): string {
  if (typeof node === 'string') return node;
  let text = '';
  for (const c of node.children) text += textOf(c);
  return text;
}

/** すぐ下の、名前が tag の要素の字をつなぐ（無ければ空文字） */
function textOfNamed(node: XmlNode, tag: string): string {
  return childrenNamed(node, tag).map(textOf).join('');
}

/** すぐ下の、名前が exclude の要素を除いて、字を XML の順につなぐ（別表の題を除く用） */
function textOfExcept(node: XmlNode, exclude: string): string {
  let text = '';
  for (const c of node.children) {
    if (typeof c !== 'string' && c.tag === exclude) continue;
    text += textOf(c);
  }
  return text;
}

/**
 * 並びを保たない読み方（オブジェクトの形）のノードから、すべての字を再帰的に取り出して連結する。
 * 属性 (`@_*`) は無視する。
 *
 * 取り込み（`parseLawXml`）は v0.22.1 から文書の並びを保った木を読むので、この関数を使わない
 * （SPEC-EGOV-CLI-BULK-DOWNLOAD-040）。オブジェクトの形の値から字を取り出す汎用の関数として残している
 */
export function extractInlineText(node: unknown): string {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (typeof node === 'number') return String(node);
  if (typeof node === 'boolean') return '';
  if (Array.isArray(node)) {
    return node.map(extractInlineText).join('');
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    let text = '';
    for (const [key, val] of Object.entries(obj)) {
      if (key.startsWith('@_')) continue;
      text += extractInlineText(val);
    }
    return text;
  }
  return '';
}

/** undefined / 空文字 を null に正規化 */
function strOrNull(v: string | undefined | null): string | null {
  if (v == null) return null;
  const trimmed = v.trim();
  return trimmed.length > 0 ? trimmed : null;
}
