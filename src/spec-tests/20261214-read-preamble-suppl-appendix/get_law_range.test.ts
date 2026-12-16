/**
 * 受入テスト: get_law_range の附則の別表・様式・付録（差分 20261214-read-preamble-suppl-appendix、#132）
 *
 * 期待値の正本は specs/changes/20261214-read-preamble-suppl-appendix/specs/get_law_range/spec.md
 * （ADDED SPEC-EGOV-GET-LAW-RANGE-036・037）。
 * e-Gov への通信は fetch の差し替えで返す（木は test-helpers/read-preamble-suppl-appendix-fixture.ts）。
 *
 * 037 は、条と別表の本文の長さを大きく離して、節の見出しや表の罫線の文字数で結果が変わらないようにしてある
 * （max_chars は下限の 2,000）。
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { _resetCachesForTest } from '../../services/law-service.js';
import { type AnyObj, type Harness, startHarness } from '../../test-helpers/mcp-harness.js';
import {
  FIG_SRC_TEXT,
  LIMIT_LAW,
  limitTree,
  makeRoute,
  S4_APPDX_TEXT,
  S4_STYLE1_TEXT,
  S4_TABLE1_TEXT,
  S4_TABLE2_TEXT,
  UNYU,
  UNYU_S3_SENTENCE,
} from '../../test-helpers/read-preamble-suppl-appendix-fixture.js';

let h: Harness;
let limit: AnyObj;

beforeEach(async () => {
  limit = limitTree([10], [10]);
  h = await startHarness(makeRoute(() => limit));
});
afterEach(async () => {
  await h.close();
});

async function range(args: Record<string, unknown>): Promise<AnyObj> {
  const r = await h.call('get_law_range', args);
  if (r.isError) throw new Error(`unexpected error: ${r.text}`);
  return r.body;
}

const lines = (md: string): string[] => md.split('\n');
const NOTE_COUNT = (total: number, returned: number) =>
  `附則の別表など ${total} 件のうち ${returned} 件を返しました`;
const NOTE_REST =
  '入り切らなかった別表は、get_law に suppl_index と appendix を付けて 1 つずつ取れます';
const BODY_CHARS_SENTENCE = /本文 [\d,]+ 文字/;

// ---------- SPEC-EGOV-GET-LAW-RANGE-036 ----------

describe('SPEC-EGOV-GET-LAW-RANGE-036 suppl_index の範囲の別表類', () => {
  it('SPEC-EGOV-GET-LAW-RANGE-036 条の節の後に ## 別表(m) <題><関係する条の表記> の節を置き、表は Markdown の表にする', async () => {
    const r = await range({ law_name: UNYU.title, suppl_index: 1 });
    const ls = lines(r.markdown);
    const a1 = ls.indexOf('## 第1条');
    const a2 = ls.indexOf('## 第2条');
    const t1 = ls.indexOf('## 別表(1) 附則別表（附則第二条関係）');
    expect(a1).toBeGreaterThan(0);
    expect(a2).toBeGreaterThan(a1);
    expect(t1).toBeGreaterThan(a2);
    const section = ls.slice(t1).join('\n');
    expect(section).toContain(
      [
        '|  |  |',
        '| --- | --- |',
        '| 区分 | 標準軽油使用量 |',
        '| 営業用バスの標準軽油使用量 | １３，３２０リットル |',
      ].join('\n')
    );
    // 別表の節は出典の --- の行より前
    expect(ls.lastIndexOf('---')).toBeGreaterThan(t1);
  });

  it('SPEC-EGOV-GET-LAW-RANGE-036 range.appendices に番号順の一覧と returned を入れ、article_count・returned_count・articles は条だけを数える', async () => {
    const r = await range({ law_name: UNYU.title, suppl_index: 1 });
    expect(r.range.appendices).toEqual([
      {
        index: 1,
        tag: 'SupplProvisionAppdxTable',
        title: '附則別表',
        related_article: '（附則第二条関係）',
        returned: true,
      },
    ]);
    expect(r.range.article_count).toBe(2);
    expect(r.range.returned_count).toBe(2);
    expect(r.range.truncated).toBe(false);
    expect(r.articles.map((a: AnyObj) => a.num)).toEqual(['1', '2']);
  });

  it('SPEC-EGOV-GET-LAW-RANGE-036 range.note と markdown の末尾の同じ行に、本文の文字数の文の前で、別表類を何件返したかを書く', async () => {
    const r = await range({ law_name: UNYU.title, suppl_index: 1 });
    const note = r.range.note as string;
    const at = note.indexOf(NOTE_COUNT(1, 1));
    expect(at).toBeGreaterThanOrEqual(0);
    const chars = note.search(BODY_CHARS_SENTENCE);
    expect(chars).toBeGreaterThan(at);
    expect(lines(r.markdown)).toContain(note);
    // 入れ切ったときは、入り切らなかった別表の案内を書かない
    expect(note).not.toContain(NOTE_REST);
  });

  it('SPEC-EGOV-GET-LAW-RANGE-036 range.body_chars は条の節と別表類の節を合わせた文字数', async () => {
    limit = limitTree([300, 300], []);
    const without = await range({ law_name: LIMIT_LAW.title, suppl_index: 1 });
    limit = limitTree([300, 300], [500]);
    // 法令本文はキャッシュされるので、木を差し替えた後は捨てる
    _resetCachesForTest();
    const withTable = await range({ law_name: LIMIT_LAW.title, suppl_index: 1 });
    expect(withTable.range.appendices.map((a: AnyObj) => a.returned)).toEqual([true]);
    expect(withTable.range.body_chars - without.range.body_chars).toBeGreaterThanOrEqual(500);
  });

  it('SPEC-EGOV-GET-LAW-RANGE-036 項だけの附則では、項の本文の後に別表類の節を入れる', async () => {
    const r = await range({ law_name: UNYU.title, suppl_index: 3 });
    const md = r.markdown as string;
    const sentence = md.indexOf(UNYU_S3_SENTENCE);
    const t1 = lines(md).indexOf('## 別表(1) 附則別表');
    expect(sentence).toBeGreaterThan(0);
    expect(t1).toBeGreaterThan(0);
    expect(md.indexOf('## 別表(1) 附則別表')).toBeGreaterThan(sentence);
    expect(md).toContain('| 水素イオン濃度 | 五・八以上八・六以下 |');
    expect(r.range.article_count).toBe(0);
    expect(r.range.appendices).toEqual([
      {
        index: 1,
        tag: 'SupplProvisionAppdxTable',
        title: '附則別表',
        related_article: null,
        returned: true,
      },
    ]);
  });

  it('SPEC-EGOV-GET-LAW-RANGE-036 別表・様式・付録を番号順（別表 → 様式 → 付録）に入れる。図は字にせず、図だけの様式は案内の 1 行にする', async () => {
    const r = await range({ law_name: UNYU.title, suppl_index: 4 });
    const ls = lines(r.markdown);
    const heads = ls.filter((l) => l.startsWith('## 別表('));
    expect(heads.map((l) => l.trimEnd())).toEqual([
      '## 別表(1) 附則別表第一（附則第一条関係）',
      '## 別表(2) 附則別表第二',
      '## 別表(3) 附則第一号様式',
      '## 別表(4)',
      '## 別表(5) 附則第二号様式',
      '## 別表(6) 附則付録',
    ]);
    // 条の節の後
    expect(ls.indexOf(heads[0])).toBeGreaterThan(ls.indexOf('## 第1条'));
    const sectionOf = (i: number): string => {
      const start = ls.indexOf(heads[i]);
      const end = i + 1 < heads.length ? ls.indexOf(heads[i + 1]) : ls.lastIndexOf('---');
      return ls.slice(start + 1, end).join('\n');
    };
    expect(sectionOf(0)).toContain(S4_TABLE1_TEXT);
    expect(sectionOf(1)).toContain(S4_TABLE2_TEXT);
    expect(lines(sectionOf(2))).toContain(S4_STYLE1_TEXT);
    expect(sectionOf(3)).toContain('（この様式は図だけです。図は list_attachments で探せます）');
    expect(sectionOf(4)).toContain('（この様式は図だけです。図は list_attachments で探せます）');
    expect(sectionOf(5)).toContain(S4_APPDX_TEXT);
    expect(sectionOf(0)).not.toContain('この様式は図だけです');
    expect(r.markdown).not.toContain(FIG_SRC_TEXT);
    expect(r.range.appendices.map((a: AnyObj) => [a.index, a.tag, a.returned])).toEqual([
      [1, 'SupplProvisionAppdxTable', true],
      [2, 'SupplProvisionAppdxTable', true],
      [3, 'SupplProvisionAppdxStyle', true],
      [4, 'SupplProvisionAppdxStyle', true],
      [5, 'SupplProvisionAppdxStyle', true],
      [6, 'SupplProvisionAppdx', true],
    ]);
    expect(r.range.note).toContain(NOTE_COUNT(6, 6));
  });

  it('SPEC-EGOV-GET-LAW-RANGE-036 別表類の無い附則では range.appendices は空の配列で、別表類の文を書かない', async () => {
    const r = await range({ law_name: UNYU.title, suppl_index: 2 });
    expect(r.range.appendices).toEqual([]);
    expect(r.range.note).not.toContain('附則の別表など');
    expect(r.markdown).not.toContain('## 別表(');
  });

  it('SPEC-EGOV-GET-LAW-RANGE-036 本則の範囲（path・章の番号）では range.appendices は空の配列で、別表類の節を入れない', async () => {
    for (const args of [{ path: 'Chapter1' }, { chapter: 1 }]) {
      const r = await range({ law_name: UNYU.title, ...args });
      expect(r.range.appendices).toEqual([]);
      expect(r.markdown).not.toContain('## 別表(');
      expect(r.range.note).not.toContain('附則の別表など');
    }
  });
});

// ---------- SPEC-EGOV-GET-LAW-RANGE-037 ----------

describe('SPEC-EGOV-GET-LAW-RANGE-037 文字数の上限と別表類', () => {
  const getLawAction = (m: number, title: string, extra: Record<string, unknown> = {}) => ({
    action: 'get_law',
    reason: `附則(1) の別表(${m})（${title}）を取れます`,
    example: { law_name: LIMIT_LAW.title, suppl_index: 1, appendix: m, ...extra },
  });

  it('SPEC-EGOV-GET-LAW-RANGE-037 条を最後まで返したときは別表類を番号順に入れ、max_chars を超えるものの手前で止める（後ろの小さいものも入れない）', async () => {
    // 条 2 件で本文 500 文字、別表(1) 900 文字、別表(2) 2,500 文字、別表(3) 200 文字
    limit = limitTree([250, 250], [900, 2500, 200]);
    const r = await range({ law_name: LIMIT_LAW.title, suppl_index: 1, max_chars: 2000 });
    expect(r.range.truncated).toBe(false);
    expect(r.range.returned_count).toBe(2);
    expect(r.range.appendices.map((a: AnyObj) => a.returned)).toEqual([true, false, false]);
    expect(r.range.body_chars).toBeLessThanOrEqual(2000);
    const heads = lines(r.markdown).filter((l) => l.startsWith('## 別表('));
    expect(heads).toEqual(['## 別表(1) 附則別表第一']);
    expect(r.markdown).not.toContain('い'.repeat(2500));
  });

  it('SPEC-EGOV-GET-LAW-RANGE-037 入れなかった別表類があるときは、range.note に案内を足し、range.next_actions に get_law の呼び出し例を番号順に入れる', async () => {
    limit = limitTree([250, 250], [900, 2500, 200]);
    const r = await range({ law_name: LIMIT_LAW.title, suppl_index: 1, max_chars: 2000 });
    const note = r.range.note as string;
    const count = note.indexOf(NOTE_COUNT(3, 1));
    const rest = note.indexOf(NOTE_REST);
    expect(count).toBeGreaterThanOrEqual(0);
    expect(rest).toBeGreaterThan(count);
    expect(lines(r.markdown)).toContain(note);
    expect(r.range.next_actions).toEqual([
      getLawAction(2, '附則別表第二'),
      getLawAction(3, '附則別表第三'),
    ]);
    // 別表類を入れ切れなかっただけでは、条の打ち切りの印は立てない
    expect(r.range.truncated).toBe(false);
    expect(r.range.next_from_article ?? null).toBeNull();
  });

  it('SPEC-EGOV-GET-LAW-RANGE-037 at を渡していれば、get_law の example に同じ at を入れる', async () => {
    limit = limitTree([250, 250], [900, 2500, 200]);
    const r = await range({
      law_name: LIMIT_LAW.title,
      suppl_index: 1,
      max_chars: 2000,
      at: '2020-04-01',
    });
    expect(r.range.next_actions).toEqual([
      getLawAction(2, '附則別表第二', { at: '2020-04-01' }),
      getLawAction(3, '附則別表第三', { at: '2020-04-01' }),
    ]);
  });

  it('SPEC-EGOV-GET-LAW-RANGE-037 条を上限で打ち切ったときは別表類を 1 件も入れず、条の続きの案内の後ろに get_law の案内を並べる', async () => {
    // 条 2 件（1,500 文字・600 文字）。2 条目で打ち切る
    limit = limitTree([1500, 600], [900, 2500, 200]);
    const r = await range({ law_name: LIMIT_LAW.title, suppl_index: 1, max_chars: 2000 });
    expect(r.range.truncated).toBe(true);
    expect(r.range.next_from_article).toBe('2');
    expect(r.range.appendices.map((a: AnyObj) => a.returned)).toEqual([false, false, false]);
    expect(r.markdown).not.toContain('## 別表(');
    expect(r.range.next_actions[0]).toMatchObject({
      action: 'get_law_range',
      example: { law_name: LIMIT_LAW.title, suppl_index: 1, from_article: '2', max_chars: 2000 },
    });
    expect(r.range.next_actions.slice(1)).toEqual([
      getLawAction(1, '附則別表第一'),
      getLawAction(2, '附則別表第二'),
      getLawAction(3, '附則別表第三'),
    ]);
    expect(r.range.note).toContain(NOTE_COUNT(3, 0));
    expect(r.range.note).toContain(NOTE_REST);
  });

  it('SPEC-EGOV-GET-LAW-RANGE-037 from_article で続きを取り、範囲の最後の条まで返した呼び出しで別表類が入る', async () => {
    limit = limitTree([1500, 600], [900, 2500, 200]);
    const r = await range({
      law_name: LIMIT_LAW.title,
      suppl_index: 1,
      max_chars: 2000,
      from_article: '2',
    });
    expect(r.range.truncated).toBe(false);
    expect(r.articles.map((a: AnyObj) => a.num)).toEqual(['2']);
    expect(r.range.appendices.map((a: AnyObj) => a.returned)).toEqual([true, false, false]);
    expect(lines(r.markdown).filter((l) => l.startsWith('## 別表('))).toEqual([
      '## 別表(1) 附則別表第一',
    ]);
  });

  it('SPEC-EGOV-GET-LAW-RANGE-037 get_law の案内は、入れなかった別表類の番号順に先頭の 5 件まで', async () => {
    limit = limitTree([250, 250], [2500, 100, 100, 100, 100, 100, 100]);
    const r = await range({ law_name: LIMIT_LAW.title, suppl_index: 1, max_chars: 2000 });
    expect(r.range.truncated).toBe(false);
    expect(r.range.appendices.map((a: AnyObj) => a.returned)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(r.range.next_actions).toEqual([
      getLawAction(1, '附則別表第一'),
      getLawAction(2, '附則別表第二'),
      getLawAction(3, '附則別表第三'),
      getLawAction(4, '附則別表第四'),
      getLawAction(5, '附則別表第五'),
    ]);
    expect(r.range.note).toContain(NOTE_COUNT(7, 0));
  });

  it('SPEC-EGOV-GET-LAW-RANGE-037 条も項の本文も無い附則では、1 件目の別表類だけは max_chars を超えても入れる', async () => {
    limit = limitTree([], [2500, 200]);
    const r = await range({ law_name: LIMIT_LAW.title, suppl_index: 1, max_chars: 2000 });
    expect(r.range.appendices.map((a: AnyObj) => a.returned)).toEqual([true, false]);
    expect(r.range.body_chars).toBeGreaterThan(2000);
    expect(r.range.truncated).toBe(false);
    expect(r.markdown).toContain('い'.repeat(2500));
    expect(lines(r.markdown).filter((l) => l.startsWith('## 別表('))).toEqual([
      '## 別表(1) 附則別表第一',
    ]);
    expect(r.range.next_actions).toEqual([getLawAction(2, '附則別表第二')]);
  });
});
