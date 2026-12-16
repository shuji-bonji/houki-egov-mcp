/**
 * 受入テスト: get_law の前文と、附則の別表・様式・付録（差分 20261214-read-preamble-suppl-appendix、#132）
 *
 * 期待値の正本は specs/changes/20261214-read-preamble-suppl-appendix/specs/get_law/spec.md
 * （ADDED SPEC-EGOV-GET-LAW-044・045・046）。
 * e-Gov への通信は fetch の差し替えで返す（木は test-helpers/read-preamble-suppl-appendix-fixture.ts）。
 */

import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer } from '../../server.js';
import { type AnyObj, type Harness, startHarness } from '../../test-helpers/mcp-harness.js';
import {
  FIG_SRC_TEXT,
  KENPO,
  MINPO,
  makeRoute,
  PREAMBLE_PARAGRAPHS,
  S4_APPDX_TEXT,
  S4_STYLE1_TEXT,
  S4_TABLE1_TEXT,
  S4_TABLE2_TEXT,
  UNYU,
  UNYU_S3_AMEND,
} from '../../test-helpers/read-preamble-suppl-appendix-fixture.js';

let h: Harness;

beforeEach(async () => {
  h = await startHarness(makeRoute());
});
afterEach(async () => {
  await h.close();
});

const lawDataCalls = () => h.urls().filter((u) => u.pathname.includes('/law_data/'));

async function ok(args: Record<string, unknown>): Promise<AnyObj> {
  const r = await h.call('get_law', args);
  if (r.isError) throw new Error(`unexpected error: ${r.text}`);
  return r.body;
}

async function err(args: Record<string, unknown>): Promise<AnyObj> {
  const r = await h.call('get_law', args);
  if (!r.isError) throw new Error(`エラーになるはずが成功した: ${r.text}`);
  return r.body;
}

const lines = (md: string): string[] => md.split('\n');
/** markdown の本文（出典の `---` の行より前） */
const bodyOf = (md: string): string => md.slice(0, md.lastIndexOf('\n---\n'));

// ---------- SPEC-EGOV-GET-LAW-044 前文 ----------

describe('SPEC-EGOV-GET-LAW-044 article: "前文"', () => {
  it('SPEC-EGOV-GET-LAW-044 markdown は # <法令名> 前文 で始まり、段落を空行で区切って並べ、項番号の行を付けない', async () => {
    const r = await ok({ law_name: KENPO.title, article: '前文' });
    const md = r.markdown as string;
    expect(lines(md)[0]).toBe('# 日本国憲法 前文');
    const body = bodyOf(md);
    expect(body).toContain(PREAMBLE_PARAGRAPHS.join('\n\n'));
    // 見出しの後の本文は 4 つの段落だけ
    expect(
      lines(body)
        .slice(1)
        .filter((l) => l.trim() !== '')
    ).toEqual([...PREAMBLE_PARAGRAPHS]);
    expect(md).not.toMatch(/\*\*第\d+項\*\*/);
  });

  it('SPEC-EGOV-GET-LAW-044 前文の字にもルビの規則を使う（読みを入れない）', async () => {
    const r = await ok({ law_name: KENPO.title, article: '前文' });
    expect(r.markdown).toContain('日本国民は、恒久の平和を念願する。');
    expect(r.markdown).not.toContain('恒こう');
  });

  it('SPEC-EGOV-GET-LAW-044 markdown の末尾に出典の行を置く（SPEC-EGOV-GET-LAW-021 と同じ）', async () => {
    const r = await ok({ law_name: KENPO.title, article: '前文' });
    const ls = lines(r.markdown);
    const sep = ls.lastIndexOf('---');
    expect(sep).toBeGreaterThan(0);
    expect(ls[sep + 1]).toBe('出典：e-Gov法令検索（デジタル庁）');
    expect(ls[sep + 2]).toBe('URL: https://laws.e-gov.go.jp/law/321CONSTITUTION');
    expect(ls[sep + 3]).toMatch(/^取得日時: /);
  });

  it('SPEC-EGOV-GET-LAW-044 前後の空白を除いて 前文 なら前文を返す', async () => {
    const r = await ok({ law_name: KENPO.title, article: ' 前文　' });
    expect(lines(r.markdown)[0]).toBe('# 日本国憲法 前文');
  });

  it('SPEC-EGOV-GET-LAW-044 json の data は article_num: "Preamble"、node.tag: "Preamble"、paragraph_num・item_num・suppl_index・appendix は null', async () => {
    const r = await ok({ law_name: KENPO.title, article: '前文', format: 'json' });
    expect(r.data.article_num).toBe('Preamble');
    expect(r.data.node.tag).toBe('Preamble');
    expect(r.data).toHaveProperty('paragraph_num', null);
    expect(r.data).toHaveProperty('item_num', null);
    expect(r.data).toHaveProperty('suppl_index', null);
    expect(r.data).toHaveProperty('appendix', null);
  });

  it('SPEC-EGOV-GET-LAW-044 at を渡すと、法令本文の取得に asof を付ける', async () => {
    const r = await ok({ law_name: KENPO.title, article: '前文', at: '2020-04-01' });
    expect(lines(r.markdown)[0]).toBe('# 日本国憲法 前文');
    const calls = lawDataCalls();
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((u) => u.searchParams.get('asof') === '2020-04-01')).toBe(true);
    expect(r.markdown).toContain('時点: 2020-04-01');
  });

  it('SPEC-EGOV-GET-LAW-044 paragraph・item・suppl_index を一緒に渡すと、法令を取らずに INVALID_ARGUMENT', async () => {
    for (const extra of [{ paragraph: 2 }, { item: 1 }, { suppl_index: 1 }]) {
      const e = await err({ law_name: KENPO.title, article: '前文', ...extra });
      expect(e.code).toBe('INVALID_ARGUMENT');
      expect(e.error).toBe('前文には paragraph・item・suppl_index・appendix を付けられません');
    }
    expect(lawDataCalls()).toHaveLength(0);
  });

  it('SPEC-EGOV-GET-LAW-044 appendix を一緒に渡しても、法令を取らずに INVALID_ARGUMENT', async () => {
    const e = await err({ law_name: KENPO.title, article: '前文', suppl_index: 1, appendix: 1 });
    expect(e.code).toBe('INVALID_ARGUMENT');
    expect(lawDataCalls()).toHaveLength(0);
  });

  it('SPEC-EGOV-GET-LAW-044 前文の無い法令では ARTICLE_NOT_FOUND を返し、get_toc を案内する', async () => {
    const e = await err({ law_name: MINPO.title, article: '前文' });
    expect(e.code).toBe('ARTICLE_NOT_FOUND');
    expect(e.error).toBe('条文が見つかりません: 前文');
    expect(e.hint).toBe('この法令に前文はありません');
    expect(e.next_actions).toContainEqual(
      expect.objectContaining({ action: 'get_toc', example: { law_name: '民法' } })
    );
  });

  it('SPEC-EGOV-GET-LAW-044 前文 以外の書き方（"前　文"・"Preamble"）は条番号として読み、読めなければ INVALID_ARTICLE_NUM', async () => {
    for (const article of ['前　文', 'Preamble']) {
      const e = await err({ law_name: KENPO.title, article });
      expect(e.code).toBe('INVALID_ARTICLE_NUM');
    }
  });

  it('SPEC-EGOV-GET-LAW-044 条番号を渡したときの応答は変わらない', async () => {
    const r = await ok({ law_name: KENPO.title, article: '9' });
    expect(lines(r.markdown)[0]).toBe('# 日本国憲法 第9条');
    expect(r.markdown).toContain('日本国民は、国際平和を誠実に希求する。');
    expect(r.markdown).not.toContain(PREAMBLE_PARAGRAPHS[1]);
  });
});

// ---------- SPEC-EGOV-GET-LAW-045 附則の別表・様式・付録 ----------

describe('SPEC-EGOV-GET-LAW-045 suppl_index と appendix', () => {
  it('SPEC-EGOV-GET-LAW-045 tools/list の inputSchema の appendix は type: "integer"、minimum: 1', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = createServer();
    const client = new Client({ name: 'houki-egov-spec-test', version: '0.0.0' });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const res = await client.listTools();
      const tool = res.tools.find((t) => t.name === 'get_law');
      const props = tool?.inputSchema.properties as Record<string, AnyObj>;
      expect(props.appendix).toMatchObject({ type: 'integer', minimum: 1 });
    } finally {
      await client.close();
    }
  });

  it('SPEC-EGOV-GET-LAW-045 appendix の 0・負の数・小数は INVALID_ARGUMENT', async () => {
    const zero = await err({ law_name: UNYU.title, suppl_index: 1, appendix: 0 });
    expect(zero.code).toBe('INVALID_ARGUMENT');
    expect(zero.detail.issues).toEqual([{ path: 'appendix', message: '1 以上で指定してください' }]);
    for (const v of [-1, 1.5]) {
      const e = await err({ law_name: UNYU.title, suppl_index: 1, appendix: v });
      expect(e.code).toBe('INVALID_ARGUMENT');
    }
    expect(lawDataCalls()).toHaveLength(0);
  });

  it('SPEC-EGOV-GET-LAW-045 markdown は 1 行目 # <法令名> 附則(n) 別表(m)、2 行目に附則の見出し、3 行目に題と関係する条の表記、その後に表', async () => {
    const r = await ok({ law_name: UNYU.title, suppl_index: 1, appendix: 1 });
    const ls = lines(r.markdown);
    expect(ls[0]).toBe('# 運輸事業の振興の助成に関する法律施行規則 附則(1) 別表(1)');
    expect(ls[1]).toBe('附則(1) 制定時');
    expect(ls[2]).toBe('附則別表（附則第二条関係）');
    // 見出し行の無い表は、空の見出し行の後に 1 行目からデータを出す（SPEC-EGOV-GET-LAW-016 と同じ）
    expect(r.markdown).toContain(
      [
        '|  |  |',
        '| --- | --- |',
        '| 区分 | 標準軽油使用量 |',
        '| 営業用バスの標準軽油使用量 | １３，３２０リットル |',
      ].join('\n')
    );
    // 附則の条の本文は入れない
    expect(r.markdown).not.toContain('交付金の額は、附則別表により算定する。');
  });

  it('SPEC-EGOV-GET-LAW-045 改正法の附則では 2 行目に改正法の法令番号、関係する条の表記が無ければ 3 行目は題だけ', async () => {
    const r = await ok({ law_name: UNYU.title, suppl_index: 3, appendix: 1 });
    const ls = lines(r.markdown);
    expect(ls[0]).toBe('# 運輸事業の振興の助成に関する法律施行規則 附則(3) 別表(1)');
    expect(ls[1]).toBe(`附則(3) ${UNYU_S3_AMEND}`);
    expect(ls[2]).toBe('附則別表');
    expect(r.markdown).toContain('| 水素イオン濃度 | 五・八以上八・六以下 |');
    // 項だけの附則の項の文は入れない
    expect(r.markdown).not.toContain('暫定の基準は附則別表による。');
  });

  it('SPEC-EGOV-GET-LAW-045 番号は別表 → 様式 → 付録の順に数えたもの（get_toc の appendices[].index と同じ）', async () => {
    const expected: Array<[number, string, string | null]> = [
      [1, '附則別表第一（附則第一条関係）', S4_TABLE1_TEXT],
      [2, '附則別表第二', S4_TABLE2_TEXT],
      [3, '附則第一号様式', S4_STYLE1_TEXT],
      [5, '附則第二号様式', null],
      [6, '附則付録', S4_APPDX_TEXT],
    ];
    for (const [m, title, text] of expected) {
      const r = await ok({ law_name: UNYU.title, suppl_index: 4, appendix: m });
      const ls = lines(r.markdown);
      // 様式と付録も、1 行目は 別表(<m>) と書く
      expect(ls[0]).toBe(`# 運輸事業の振興の助成に関する法律施行規則 附則(4) 別表(${m})`);
      expect(ls[2]).toBe(title);
      if (text !== null) expect(r.markdown).toContain(text);
    }
  });

  it('SPEC-EGOV-GET-LAW-045 様式の字は要素ごとに 1 行にし、図は字にしない', async () => {
    const r = await ok({ law_name: UNYU.title, suppl_index: 4, appendix: 3 });
    expect(lines(r.markdown)).toContain(S4_STYLE1_TEXT);
    expect(r.markdown).not.toContain(FIG_SRC_TEXT);
  });

  it('SPEC-EGOV-GET-LAW-045 字が 1 つも無い様式（図だけ）は、本文の代わりに list_attachments を案内する 1 行を置く', async () => {
    for (const m of [4, 5]) {
      const r = await ok({ law_name: UNYU.title, suppl_index: 4, appendix: m });
      const body = bodyOf(r.markdown);
      expect(lines(body)).toContain('（この様式は図だけです。図は list_attachments で探せます）');
      expect(r.markdown).not.toContain(FIG_SRC_TEXT);
    }
    // 題も無い様式は、1 行目の後に題の行を置かず案内の行だけ（字の無い本文）
    const noTitle = await ok({ law_name: UNYU.title, suppl_index: 4, appendix: 4 });
    expect(
      lines(bodyOf(noTitle.markdown))
        .slice(2)
        .filter((l) => l.trim() !== '')
    ).toEqual(['（この様式は図だけです。図は list_attachments で探せます）']);
  });

  it('SPEC-EGOV-GET-LAW-045 字のある別表には、図だけの案内の行を置かない', async () => {
    const r = await ok({ law_name: UNYU.title, suppl_index: 1, appendix: 1 });
    expect(r.markdown).not.toContain('この様式は図だけです');
  });

  it('SPEC-EGOV-GET-LAW-045 json の data は article_num: null、node はその要素、suppl_index・appendix は渡した番号、paragraph_num・item_num は null', async () => {
    const t = await ok({ law_name: UNYU.title, suppl_index: 1, appendix: 1, format: 'json' });
    expect(t.data).toHaveProperty('article_num', null);
    expect(t.data.node.tag).toBe('SupplProvisionAppdxTable');
    expect(t.data.suppl_index).toBe(1);
    expect(t.data.appendix).toBe(1);
    expect(t.data).toHaveProperty('paragraph_num', null);
    expect(t.data).toHaveProperty('item_num', null);

    const s = await ok({ law_name: UNYU.title, suppl_index: 4, appendix: 3, format: 'json' });
    expect(s.data.node.tag).toBe('SupplProvisionAppdxStyle');
    expect(s.data.appendix).toBe(3);
    const a = await ok({ law_name: UNYU.title, suppl_index: 4, appendix: 6, format: 'json' });
    expect(a.data.node.tag).toBe('SupplProvisionAppdx');
  });

  it('SPEC-EGOV-GET-LAW-045 appendix を渡さないときの data.appendix は null（キーは常に置く）', async () => {
    const main = await ok({ law_name: UNYU.title, article: '1', format: 'json' });
    expect(main.data).toHaveProperty('appendix', null);
    const suppl = await ok({ law_name: UNYU.title, article: '2', suppl_index: 1, format: 'json' });
    expect(suppl.data).toHaveProperty('appendix', null);
    expect(suppl.data.suppl_index).toBe(1);
  });

  it('SPEC-EGOV-GET-LAW-045 appendix を渡して suppl_index を渡さないと、法令を取らずに INVALID_ARGUMENT', async () => {
    const e = await err({ law_name: UNYU.title, appendix: 1 });
    expect(e.code).toBe('INVALID_ARGUMENT');
    expect(e.error).toBe('appendix を渡すときは suppl_index も渡してください');
    expect(e.hint).toBe(
      'appendix で取れるのは附則の別表・様式・付録です。本則の別表はこのツールでは取れません'
    );
    expect(lawDataCalls()).toHaveLength(0);
  });

  it('SPEC-EGOV-GET-LAW-045 appendix と一緒に article・paragraph・item を渡すと、法令を取らずに INVALID_ARGUMENT', async () => {
    for (const extra of [{ article: '1' }, { paragraph: 1 }, { item: 1 }]) {
      const e = await err({ law_name: UNYU.title, suppl_index: 1, appendix: 1, ...extra });
      expect(e.code).toBe('INVALID_ARGUMENT');
      expect(e.error).toBe('appendix を渡すときは article・paragraph・item を渡せません');
    }
    expect(lawDataCalls()).toHaveLength(0);
  });

  it('SPEC-EGOV-GET-LAW-045 その番号の附則が無いときは RANGE_NOT_FOUND（hint に附則の本数）', async () => {
    const e = await err({ law_name: UNYU.title, suppl_index: 9, appendix: 1 });
    expect(e.code).toBe('RANGE_NOT_FOUND');
    expect(e.hint).toContain('附則は 4 本');
  });

  it('SPEC-EGOV-GET-LAW-045 その附則にその番号の別表類が無いときは ARTICLE_NOT_FOUND で、hint に件数、get_law_range を案内する', async () => {
    const e = await err({ law_name: UNYU.title, suppl_index: 1, appendix: 2 });
    expect(e.code).toBe('ARTICLE_NOT_FOUND');
    expect(e.error).toBe('条文が見つかりません: 附則(1) 別表(2)');
    expect(e.hint).toBe('附則(1) の別表・様式・付録は 1 件です（appendix は 1〜1）');
    expect(e.next_actions).toContainEqual(
      expect.objectContaining({
        action: 'get_law_range',
        example: { law_name: UNYU.title, suppl_index: 1 },
      })
    );

    const six = await err({ law_name: UNYU.title, suppl_index: 4, appendix: 7 });
    expect(six.code).toBe('ARTICLE_NOT_FOUND');
    expect(six.hint).toBe('附則(4) の別表・様式・付録は 6 件です（appendix は 1〜6）');
  });

  it('SPEC-EGOV-GET-LAW-045 別表類の無い附則では、hint にそのことを書く', async () => {
    const e = await err({ law_name: UNYU.title, suppl_index: 2, appendix: 1 });
    expect(e.code).toBe('ARTICLE_NOT_FOUND');
    expect(e.error).toBe('条文が見つかりません: 附則(2) 別表(1)');
    expect(e.hint).toBe('附則(2) に別表・様式・付録はありません');
    expect(e.next_actions).toContainEqual(
      expect.objectContaining({
        action: 'get_law_range',
        example: { law_name: UNYU.title, suppl_index: 2 },
      })
    );
  });

  it('SPEC-EGOV-GET-LAW-045 format が toc のときは appendix を使わず目次を返す', async () => {
    const r = await ok({ law_name: UNYU.title, suppl_index: 1, appendix: 1, format: 'toc' });
    expect(r.format).toBe('toc');
    expect(lines(r.markdown)[0]).toBe('# 運輸事業の振興の助成に関する法律施行規則 — 目次');
    const miss = await ok({ law_name: UNYU.title, suppl_index: 1, appendix: 9, format: 'toc' });
    expect(miss.format).toBe('toc');
  });

  it('SPEC-EGOV-GET-LAW-045 suppl_index だけを渡したとき（appendix も無い）の INVALID_ARGUMENT は変わらない', async () => {
    const e = await err({ law_name: UNYU.title, suppl_index: 1 });
    expect(e.code).toBe('INVALID_ARGUMENT');
    expect(e.error).toBe('suppl_index を渡すときは article も渡してください');
  });
});

// ---------- SPEC-EGOV-GET-LAW-046 目次の - 前文 ----------

describe('SPEC-EGOV-GET-LAW-046 目次の前文の行', () => {
  it('SPEC-EGOV-GET-LAW-046 前文がある法令の目次は、最初の箇条書きが - 前文 で、## 本則 の見出しの前に置く', async () => {
    const r = await ok({ law_name: KENPO.title });
    expect(r.format).toBe('toc');
    const ls = lines(r.markdown);
    expect(ls[0]).toBe('# 日本国憲法 — 目次');
    const first = ls.findIndex((l) => /^\s*- /.test(l));
    expect(ls[first]).toBe('- 前文');
    expect(ls.indexOf('## 本則')).toBeGreaterThan(first);
    expect(ls.filter((l) => l.trim() === '- 前文')).toHaveLength(1);
  });

  it('SPEC-EGOV-GET-LAW-046 format: "toc" でも同じ', async () => {
    const r = await ok({ law_name: KENPO.title, format: 'toc', article: '9' });
    const ls = lines(r.markdown);
    expect(ls[ls.findIndex((l) => /^\s*- /.test(l))]).toBe('- 前文');
  });

  it('SPEC-EGOV-GET-LAW-046 前文の無い法令の目次には - 前文 の行を置かない', async () => {
    const r = await ok({ law_name: MINPO.title });
    expect(r.format).toBe('toc');
    expect(lines(r.markdown).some((l) => l.trim() === '- 前文')).toBe(false);
  });
});
