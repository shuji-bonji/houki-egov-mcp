/**
 * 受入テスト: get_toc の前文と、附則の別表・様式・付録（差分 20261214-read-preamble-suppl-appendix、#132）
 *
 * 期待値の正本は specs/changes/20261214-read-preamble-suppl-appendix/specs/get_toc/spec.md
 * （ADDED SPEC-EGOV-GET-TOC-031・032）。
 * e-Gov への通信は fetch の差し替えで返す（木は test-helpers/read-preamble-suppl-appendix-fixture.ts）。
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type AnyObj, type Harness, startHarness } from '../../test-helpers/mcp-harness.js';
import {
  KENPO,
  MINPO,
  makeRoute,
  UNYU,
  UNYU_S1_ART2_CAPTION,
  UNYU_S4_APPENDICES,
} from '../../test-helpers/read-preamble-suppl-appendix-fixture.js';

let h: Harness;

beforeEach(async () => {
  h = await startHarness(makeRoute());
});
afterEach(async () => {
  await h.close();
});

async function toc(args: Record<string, unknown>): Promise<AnyObj> {
  const r = await h.call('get_toc', args);
  if (r.isError) throw new Error(`unexpected error: ${r.text}`);
  return r.body;
}

const lines = (md: string): string[] => md.split('\n');
/** 箇条書きの行（字下げを問わない）の位置 */
const firstBullet = (ls: string[]): number => ls.findIndex((l) => /^\s*- /.test(l));

describe('SPEC-EGOV-GET-TOC-031 前文', () => {
  it('SPEC-EGOV-GET-TOC-031 前文がある法令は preamble に段落の数を入れ、markdown の目次の最初の箇条書きを - 前文 にする', async () => {
    const r = await toc({ law_name: KENPO.title });
    expect(r.preamble).toEqual({ paragraph_count: 4 });
    const ls = lines(r.markdown);
    const first = firstBullet(ls);
    expect(first).toBeGreaterThan(0);
    expect(ls[first]).toBe('- 前文');
    // 附則を返すので ## 本則 の節があり、- 前文 はその見出しの前
    const main = ls.indexOf('## 本則');
    expect(main).toBeGreaterThan(first);
    expect(ls.filter((l) => l.trim() === '- 前文')).toHaveLength(1);
  });

  it('SPEC-EGOV-GET-TOC-031 附則を返さないとき（suppl: "none"）は、本則の箇条書きの前に - 前文 を置く', async () => {
    const r = await toc({ law_name: KENPO.title, suppl: 'none' });
    expect(r.preamble).toEqual({ paragraph_count: 4 });
    const ls = lines(r.markdown);
    expect(ls).not.toContain('## 本則');
    const first = firstBullet(ls);
    expect(ls[first]).toBe('- 前文');
    // 次の箇条書きは本則の第一章
    const next = ls.findIndex((l, i) => i > first && /^\s*- /.test(l));
    expect(ls[next]).toContain('第一章　天皇');
  });

  it('SPEC-EGOV-GET-TOC-031 前文の無い法令は preamble: null で、- 前文 の行を置かない', async () => {
    const r = await toc({ law_name: MINPO.title });
    expect(r).toHaveProperty('preamble', null);
    expect(lines(r.markdown).some((l) => l.trim() === '- 前文')).toBe(false);
  });

  it('SPEC-EGOV-GET-TOC-031 前文は toc に入れず、node_count にも数えない', async () => {
    const r = await toc({ law_name: KENPO.title });
    expect(r.toc.map((n: AnyObj) => n.title)).toEqual(['第一章　天皇', '第二章　戦争の放棄']);
    // 章 2・条 2
    expect(r.node_count).toBe(4);
    expect(r.truncated).toBe(false);
  });

  it('SPEC-EGOV-GET-TOC-031 depth を渡しても preamble と - 前文 の行は変わらない', async () => {
    const r = await toc({ law_name: KENPO.title, depth: 1 });
    expect(r.preamble).toEqual({ paragraph_count: 4 });
    expect(r.node_count).toBe(2);
    expect(r.truncated).toBe(true);
    const ls = lines(r.markdown);
    expect(ls[firstBullet(ls)]).toBe('- 前文');
  });
});

describe('SPEC-EGOV-GET-TOC-032 附則の別表・様式・付録', () => {
  it('SPEC-EGOV-GET-TOC-032 附則ごとに appendices を入れ、別表類の無い附則は空の配列', async () => {
    const r = await toc({ law_name: UNYU.title });
    expect(r.suppl_provisions).toHaveLength(4);
    expect(r.suppl_provisions[0].appendices).toEqual([
      {
        index: 1,
        tag: 'SupplProvisionAppdxTable',
        title: '附則別表',
        related_article: '（附則第二条関係）',
      },
    ]);
    expect(r.suppl_provisions[1].appendices).toEqual([]);
    expect(r.suppl_provisions[2].appendices).toEqual([
      { index: 1, tag: 'SupplProvisionAppdxTable', title: '附則別表', related_article: null },
    ]);
  });

  it('SPEC-EGOV-GET-TOC-032 index は別表を出現順に、続けて様式を、続けて付録を数える（文書の並びではない）。題が無ければ title: null', async () => {
    const r = await toc({ law_name: UNYU.title });
    expect(r.suppl_provisions[3].appendices).toEqual([...UNYU_S4_APPENDICES]);
  });

  it('SPEC-EGOV-GET-TOC-032 suppl: "full" でも appendices を入れる', async () => {
    const r = await toc({ law_name: UNYU.title, suppl: 'full' });
    expect(r.suppl_provisions[0].appendices).toHaveLength(1);
    expect(r.suppl_provisions[1].appendices).toEqual([]);
    expect(r.suppl_provisions[3].appendices).toEqual([...UNYU_S4_APPENDICES]);
  });

  it('SPEC-EGOV-GET-TOC-032 article_count・paragraph_only・children と suppl.count・suppl.article_count は条だけを数える', async () => {
    const r = await toc({ law_name: UNYU.title, suppl: 'full' });
    const s = r.suppl_provisions;
    expect(s.map((x: AnyObj) => x.article_count)).toEqual([2, 1, 0, 1]);
    expect(s[2].paragraph_only).toBe(true);
    expect(s[0].paragraph_only).not.toBe(true);
    // children は条だけ（別表類のノードを入れない）
    expect(s[0].children.map((c: AnyObj) => c.num)).toEqual(['1', '2']);
    expect(s[3].children.map((c: AnyObj) => c.num)).toEqual(['1']);
    expect(r.suppl.count).toBe(4);
    expect(r.suppl.article_count).toBe(4);
  });

  it('SPEC-EGOV-GET-TOC-032 markdown の附則の行は、別表類が 1 件以上なら — 条 N 件（または 項のみ）の後に ・別表など <件数> 件 を付ける', async () => {
    const r = await toc({ law_name: UNYU.title });
    const ls = lines(r.markdown);
    expect(ls).toContain('- 附則(1) 制定時 — 条 2 件・別表など 1 件');
    expect(ls).toContain('- 附則(2) 平成二十五年三月二九日総務省・国土交通省令第一号 — 条 1 件');
    expect(ls).toContain('- 附則(3) 昭和五一年総理府令第三七号 — 項のみ・別表など 1 件');
    expect(ls).toContain(
      '- 附則(4) 令和五年三月三一日総務省・国土交通省令第二号 — 条 1 件・別表など 6 件'
    );
  });

  it('SPEC-EGOV-GET-TOC-032 suppl: "full" では、附則の中の条の行の後に、1 段下げた - 別表(<index>) <題><関係する条の表記> の行を番号順に書く', async () => {
    const r = await toc({ law_name: UNYU.title, suppl: 'full' });
    const ls = lines(r.markdown);
    const head1 = ls.findIndex((l) => l.startsWith('- 附則(1) 制定時'));
    const art2 = ls.findIndex((l, i) => i > head1 && /^\s+- 第2条 /.test(l));
    expect(art2).toBeGreaterThan(head1);
    expect(ls[art2]).toContain(UNYU_S1_ART2_CAPTION);
    expect(ls[art2 + 1]).toBe('  - 別表(1) 附則別表（附則第二条関係）');

    // 4 本目: 条の行の後に、番号順に 6 行。題の無い様式は題を書かない
    const head4 = ls.findIndex((l) => l.startsWith('- 附則(4) '));
    const rows4 = ls.slice(head4 + 1).filter((l) => /^\s+- 別表\(/.test(l));
    expect(rows4.slice(0, 6).map((l) => l.trim())).toEqual([
      '- 別表(1) 附則別表第一（附則第一条関係）',
      '- 別表(2) 附則別表第二',
      '- 別表(3) 附則第一号様式',
      expect.stringMatching(/^- 別表\(4\)\s*$/),
      '- 別表(5) 附則第二号様式',
      '- 別表(6) 附則付録',
    ]);
    const art4 = ls.findIndex((l, i) => i > head4 && /^\s+- 第1条/.test(l));
    expect(ls.indexOf(rows4[0], head4)).toBeGreaterThan(art4);
  });

  it('SPEC-EGOV-GET-TOC-032 suppl: "list" では附則の中の行を書かない（別表類の行も書かない）', async () => {
    const r = await toc({ law_name: UNYU.title });
    expect(lines(r.markdown).some((l) => /^\s+- 別表\(/.test(l))).toBe(false);
  });
});
