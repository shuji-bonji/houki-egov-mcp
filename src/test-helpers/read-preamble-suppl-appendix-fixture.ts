/**
 * 差分 20261214-read-preamble-suppl-appendix の受入テストで使う、e-Gov 法令 API の応答の差し替え。
 *
 * spec.md の例に挙がった法令（XML は 2026-12-14 JST に e-Gov 法令 API で確かめたもの）の形をまねた、
 * 説明用の木（law_full_text）を組み立てる。本文は短くしてあり、e-Gov の本文そのものではない。
 *
 * - 日本国憲法（321CONSTITUTION）: 前文（段落 4 つ、ParagraphNum は空）、本則の章 2 つ、制定時の附則 1 本
 * - 民法（129AC0000000089）: 前文の無い法令。本則の章 1 つと、附則 1 本
 * - 運輸事業の振興の助成に関する法律施行規則（423M60000808001）: 附則 4 本
 *   - 1 本目: 条 2 つと附則別表 1 つ（題と関係する条の表記あり）
 *   - 2 本目: 別表類の無い附則（条 1 つ）
 *   - 3 本目: 項だけの附則と附則別表 1 つ（題だけ。排水基準を定める省令の 6 本目の附則の形）
 *   - 4 本目: 条 1 つと、様式・別表・付録が文書の並びで交互に並ぶ 6 つ
 *     （海洋汚染等及び海上災害の防止に関する法律施行規則の 84 本目の附則の形。題の無い図だけの様式を含む）
 * - テスト附則別表法（架空）: 文字数の上限（SPEC-EGOV-GET-LAW-RANGE-037）を確かめる附則。本文の長さを引数で決める
 *
 * e-Gov の木は `{ tag, attr, children }` の形（mcp-harness の lawDataResponse に渡す）。
 * tsconfig の exclude 対象（dist には含めない）。
 */

import { lawsSearch } from './law-resolution-fixtures.js';
import { type AnyObj, type LawFixture, lawDataResponse, type Route } from './mcp-harness.js';

export const node = (tag: string, attr: Record<string, string>, children: unknown[]): AnyObj => ({
  tag,
  attr,
  children,
});

const sentence = (text: string | Array<string | AnyObj>): AnyObj =>
  node('Sentence', { Num: '1' }, Array.isArray(text) ? text : [text]);

/** 項（ParagraphNum は空）。文は文字列か、ルビを含む子の配列 */
export const paragraph = (num: string, text: string | Array<string | AnyObj>): AnyObj =>
  node('Paragraph', { Num: num }, [
    node('ParagraphNum', {}, []),
    node('ParagraphSentence', {}, [sentence(text)]),
  ]);

export const article = (num: string, title: string, text: string, caption?: string): AnyObj =>
  node('Article', { Num: num }, [
    ...(caption ? [node('ArticleCaption', {}, [caption])] : []),
    node('ArticleTitle', {}, [title]),
    paragraph('1', text),
  ]);

const chapter = (num: string, title: string, children: AnyObj[]): AnyObj =>
  node('Chapter', { Num: num }, [node('ChapterTitle', {}, [title]), ...children]);

export function supplProvision(amendLawNum: string | null, children: AnyObj[]): AnyObj {
  const attr: Record<string, string> = {};
  if (amendLawNum) attr.AmendLawNum = amendLawNum;
  return node('SupplProvision', attr, [node('SupplProvisionLabel', {}, ['附　則']), ...children]);
}

/** 表（見出し行なし）。行ごとのセルの文を受け取る */
export function tableStruct(rows: string[][]): AnyObj {
  return node('TableStruct', {}, [
    node(
      'Table',
      {},
      rows.map((cells) =>
        node(
          'TableRow',
          {},
          cells.map((c) => node('TableColumn', {}, [sentence(c)]))
        )
      )
    ),
  ]);
}

const FIG_SRC = './pict/2FH00000000001.pdf';
const fig = (): AnyObj => node('Fig', { src: FIG_SRC }, []);
/** 図の src。応答の文字列に入らないことを確かめる */
export const FIG_SRC_TEXT = FIG_SRC;

/** 附則の別表（SupplProvisionAppdxTable） */
export function supplAppdxTable(
  num: string,
  title: string | null,
  related: string | null,
  rows: string[][]
): AnyObj {
  return node('SupplProvisionAppdxTable', { Num: num }, [
    ...(title !== null ? [node('SupplProvisionAppdxTableTitle', {}, [title])] : []),
    ...(related !== null ? [node('RelatedArticleNum', {}, [related])] : []),
    tableStruct(rows),
  ]);
}

/** 附則の様式（SupplProvisionAppdxStyle）。text が null なら図だけ */
export function supplAppdxStyle(num: string, title: string | null, text: string | null): AnyObj {
  return node('SupplProvisionAppdxStyle', { Num: num }, [
    ...(title !== null ? [node('SupplProvisionAppdxStyleTitle', {}, [title])] : []),
    node('StyleStruct', {}, [node('Style', {}, text !== null ? [sentence(text)] : [fig()])]),
  ]);
}

/** 附則の付録（SupplProvisionAppdx）。題は ArithFormulaNum */
export function supplAppdx(num: string, title: string, text: string): AnyObj {
  return node('SupplProvisionAppdx', { Num: num }, [
    node('ArithFormulaNum', {}, [title]),
    node('ArithFormula', {}, [sentence(text)]),
  ]);
}

export function lawTree(title: string, body: AnyObj[]): AnyObj {
  return node('Law', {}, [node('LawBody', {}, [node('LawTitle', {}, [title]), ...body])]);
}

// ---------- 日本国憲法（前文） ----------

export const KENPO: LawFixture = {
  law_id: '321CONSTITUTION',
  title: '日本国憲法',
  law_num: '昭和二十一年憲法',
  law_type: 'Constitution',
};

/** 前文の 4 つの段落の、応答の文字列での字（3 つ目はルビの読みを除いたもの） */
export const PREAMBLE_PARAGRAPHS = [
  '日本国民は、正当に選挙された国会における代表者を通じて行動し、この憲法を確定する。',
  'そもそも国政は、国民の厳粛な信託によるものである。',
  '日本国民は、恒久の平和を念願する。',
  '日本国民は、国家の名誉にかけ、この崇高な理想と目的を達成することを誓ふ。',
] as const;

export function kenpoTree(): AnyObj {
  return lawTree(KENPO.title, [
    node('Preamble', {}, [
      paragraph('1', PREAMBLE_PARAGRAPHS[0]),
      paragraph('2', PREAMBLE_PARAGRAPHS[1]),
      // 読みのルビ（SPEC-EGOV-COMMON-LAW-TEXT-001 で文字列に入れない）
      paragraph('3', [
        '日本国民は、',
        node('Ruby', {}, ['恒', node('Rt', {}, ['こう'])]),
        '久の平和を念願する。',
      ]),
      paragraph('4', PREAMBLE_PARAGRAPHS[3]),
    ]),
    node('MainProvision', {}, [
      chapter('1', '第一章　天皇', [article('1', '第一条', '天皇は、日本国の象徴である。')]),
      chapter('2', '第二章　戦争の放棄', [
        article('9', '第九条', '日本国民は、国際平和を誠実に希求する。'),
      ]),
    ]),
    supplProvision(null, [article('100', '第百条', 'この憲法は、施行する。')]),
  ]);
}

// ---------- 民法（前文なし） ----------

export const MINPO: LawFixture = {
  law_id: '129AC0000000089',
  title: '民法',
  law_num: '明治二十九年法律第八十九号',
};

export function minpoTree(): AnyObj {
  return lawTree(MINPO.title, [
    node('MainProvision', {}, [
      chapter('1', '第一章　通則', [
        article('1', '第一条', '私権は、公共の福祉に適合しなければならない。', '（基本原則）'),
      ]),
    ]),
    supplProvision(null, [article('1', '第一条', 'この法律は、施行する。')]),
  ]);
}

// ---------- 運輸事業の振興の助成に関する法律施行規則（附則の別表・様式・付録） ----------

export const UNYU: LawFixture = {
  law_id: '423M60000808001',
  title: '運輸事業の振興の助成に関する法律施行規則',
  law_num: '平成二十三年総務省・国土交通省令第一号',
  law_type: 'MinisterialOrdinance',
};

/** 1 本目の附則の附則別表（見出し行なし） */
export const UNYU_S1_TABLE = [
  ['区分', '標準軽油使用量'],
  ['営業用バスの標準軽油使用量', '１３，３２０リットル'],
];
export const UNYU_S1_ART2_CAPTION = '（経過措置）';

/** 3 本目の附則（項だけ）の項の文と、附則別表 */
export const UNYU_S3_SENTENCE = 'この省令は、公布の日から施行する。暫定の基準は附則別表による。';
export const UNYU_S3_TABLE = [
  ['水素イオン濃度', '五・八以上八・六以下'],
  ['化学的酸素要求量', '百六十'],
];
export const UNYU_S3_AMEND = '昭和五一年総理府令第三七号';

/** 4 本目の附則の、様式・別表・付録の本文 */
export const UNYU_S4_AMEND = '令和五年三月三一日総務省・国土交通省令第二号';
export const S4_STYLE1_TEXT = '附則第一号様式の記載事項として船舶の名称を書く。';
export const S4_TABLE1_TEXT = '油の排出量の基準';
export const S4_TABLE2_TEXT = '有害液体物質の区分';
export const S4_APPDX_TEXT = '排出量を航行距離で除した値';

export function unyuTree(): AnyObj {
  return lawTree(UNYU.title, [
    node('MainProvision', {}, [
      chapter('1', '第一章　総則', [
        article('1', '第一条', '運輸事業振興助成交付金の交付について定める。'),
      ]),
    ]),
    // 1 本目: 条 2 つと附則別表
    supplProvision(null, [
      article('1', '第一条', 'この省令は、公布の日から施行する。', '（施行期日）'),
      article('2', '第二条', '交付金の額は、附則別表により算定する。', UNYU_S1_ART2_CAPTION),
      supplAppdxTable('1', '附則別表', '（附則第二条関係）', UNYU_S1_TABLE),
    ]),
    // 2 本目: 別表類の無い附則
    supplProvision('平成二十五年三月二九日総務省・国土交通省令第一号', [
      article('1', '第一条', 'この省令は、平成二十五年四月一日から施行する。'),
    ]),
    // 3 本目: 項だけの附則と、題だけの附則別表
    supplProvision(UNYU_S3_AMEND, [
      paragraph('1', UNYU_S3_SENTENCE),
      supplAppdxTable('1', '附則別表', null, UNYU_S3_TABLE),
    ]),
    // 4 本目: 文書の並びは 様式 → 別表 → 様式（図だけ・題なし） → 付録 → 様式 → 別表
    supplProvision(UNYU_S4_AMEND, [
      article('1', '第一条', 'この省令は、公布の日から施行する。'),
      supplAppdxStyle('1', '附則第一号様式', S4_STYLE1_TEXT),
      supplAppdxTable('1', '附則別表第一', '（附則第一条関係）', [[S4_TABLE1_TEXT]]),
      supplAppdxStyle('2', null, null),
      supplAppdx('1', '附則付録', S4_APPDX_TEXT),
      supplAppdxStyle('3', '附則第二号様式', null),
      supplAppdxTable('2', '附則別表第二', null, [[S4_TABLE2_TEXT]]),
    ]),
  ]);
}

/**
 * 4 本目の附則の別表類の、番号順の一覧（SPEC-EGOV-GET-TOC-032 の index の数え方: 別表を出現順に、
 * 続けて様式を出現順に、続けて付録を出現順に数える）
 */
export const UNYU_S4_APPENDICES = [
  {
    index: 1,
    tag: 'SupplProvisionAppdxTable',
    title: '附則別表第一',
    related_article: '（附則第一条関係）',
  },
  { index: 2, tag: 'SupplProvisionAppdxTable', title: '附則別表第二', related_article: null },
  { index: 3, tag: 'SupplProvisionAppdxStyle', title: '附則第一号様式', related_article: null },
  { index: 4, tag: 'SupplProvisionAppdxStyle', title: null, related_article: null },
  { index: 5, tag: 'SupplProvisionAppdxStyle', title: '附則第二号様式', related_article: null },
  { index: 6, tag: 'SupplProvisionAppdx', title: '附則付録', related_article: null },
] as const;

// ---------- テスト附則別表法（文字数の上限） ----------

export const LIMIT_LAW: LawFixture = {
  law_id: '499M60000000999',
  title: 'テスト附則別表法',
  law_num: '令和九十九年テスト省令第九百九十九号',
  law_type: 'MinisterialOrdinance',
};

/**
 * 附則 1 本目に、本文の長さ `articleChars` の条と、本文の長さ `appendixChars` の附則別表を並べた法令。
 * 別表の題は `附則別表第<漢数字>`、関係する条の表記は無い。条が 0 件なら、条も項も無い附則になる。
 */
export function limitTree(articleChars: number[], appendixChars: number[]): AnyObj {
  const kanji = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  return lawTree(LIMIT_LAW.title, [
    node('MainProvision', {}, [
      chapter('1', '第一章　総則', [article('1', '第一条', '本則の本文')]),
    ]),
    supplProvision(null, [
      ...articleChars.map((n, i) => article(String(i + 1), `第${kanji[i]}条`, 'あ'.repeat(n))),
      ...appendixChars.map((n, i) =>
        supplAppdxTable(String(i + 1), `附則別表第${kanji[i]}`, null, [['い'.repeat(n)]])
      ),
    ]),
  ]);
}

// ---------- e-Gov への問い合わせの差し替え ----------

/**
 * `/laws` は題名の部分一致と法令番号で、`/law_data/<law_id>` は法令ごとの木で答える。
 * テスト附則別表法の木は `limit()` が返すもの（テストごとに長さを変えるため）。
 */
export function makeRoute(limit: () => AnyObj = () => limitTree([10], [10])): Route {
  const laws = [KENPO, MINPO, UNYU, LIMIT_LAW];
  return (url: URL) => {
    if (url.pathname.endsWith('/laws')) return lawsSearch({ laws }, url);
    const m = /\/law_data\/([^/]+)$/.exec(url.pathname);
    if (!m) return null;
    switch (m[1]) {
      case KENPO.law_id:
        return lawDataResponse(KENPO, kenpoTree());
      case MINPO.law_id:
        return lawDataResponse(MINPO, minpoTree());
      case UNYU.law_id:
        return lawDataResponse(UNYU, unyuTree());
      case LIMIT_LAW.law_id:
        return lawDataResponse(LIMIT_LAW, limit());
      default:
        return null;
    }
  };
}
