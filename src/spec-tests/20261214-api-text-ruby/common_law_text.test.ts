/**
 * 受入テスト: e-Gov 法令 API から取った条文のルビの扱い（差分 20261214-api-text-ruby、#127）
 *
 * 期待値の正本は specs/changes/20261214-api-text-ruby/specs/common_law_text/spec.md
 * （ADDED SPEC-EGOV-COMMON-LAW-TEXT-001・002）。
 * e-Gov クライアント（`services/egov-client.js`）を `vi.mock` で差し替え、実際の e-Gov には触れない。
 * 木の形は、2026-12-14 JST に e-Gov 法令 API v2 の応答で確かめた形（spec.md の例）に合わせた。
 * ツールは createServer() を InMemoryTransport でつなぎ、tools/call の応答を見る。
 */

import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LawNode } from '../../services/egov-client.js';

const LAW_ID = '999AC0000000002';
const TITLE = 'ルビ試験法';
const LAW_NUM = '令和七年法律第二号';

/** ルビ。`ruby('幇', 'ほう')` は e-Gov の木の `{ tag: "Ruby", children: ["幇", { tag: "Rt", children: ["ほう"] }] }` */
const ruby = (...parts: string[]): LawNode => ({
  tag: 'Ruby',
  attr: {},
  children: parts.map((p, i) =>
    i % 2 === 0 ? p : ({ tag: 'Rt', attr: {}, children: p === '' ? [] : [p] } satisfies LawNode)
  ),
});

type Inline = string | LawNode;

const article = (num: string, caption: Inline[] | null, sentence: Inline[]): LawNode => ({
  tag: 'Article',
  attr: { Num: num },
  children: [
    ...(caption === null
      ? []
      : [{ tag: 'ArticleCaption', attr: {}, children: caption } satisfies LawNode]),
    { tag: 'ArticleTitle', attr: {}, children: [`第${num}条`] },
    {
      tag: 'Paragraph',
      attr: { Num: '1' },
      children: [
        { tag: 'ParagraphNum', attr: {}, children: [] },
        {
          tag: 'ParagraphSentence',
          attr: {},
          children: [
            {
              tag: 'Sentence',
              attr: { Num: '1', WritingMode: 'vertical' },
              children: sentence,
            },
          ],
        },
      ],
    },
  ],
});

const chapter = (num: string, title: Inline[], children: LawNode[]): LawNode => ({
  tag: 'Chapter',
  attr: { Num: num },
  children: [{ tag: 'ChapterTitle', attr: {}, children: title }, ...children],
});

/** 刑法 62 条の Sentence の children（spec.md 002 の例） */
const SENTENCE_62: Inline[] = ['正犯を', ruby('幇', 'ほう'), '助した者は、従犯とする。'];

const LAW_TREE: LawNode = {
  tag: 'Law',
  attr: {},
  children: [
    {
      tag: 'LawBody',
      attr: {},
      children: [
        { tag: 'LawTitle', attr: {}, children: [TITLE] },
        {
          tag: 'MainProvision',
          attr: {},
          children: [
            chapter(
              '1',
              ['第一章　共犯'],
              [article('62', ['（', ruby('幇', 'ほう'), '助）'], SENTENCE_62)]
            ),
            chapter(
              '7',
              ['第七章　', ruby('瑕疵', 'かし'), '担保責任'],
              [
                article(
                  '70',
                  ['（', ruby('と', 'ヽ'), '畜場）'],
                  [ruby('と', 'ヽ'), '畜場法による。']
                ),
                article('71', null, [ruby('砒', 'ひ', '素'), '及びその化合物']),
                article('72', null, [
                  'トリシクロ［三・三・',
                  ruby('一', '三'),
                  '・',
                  ruby('一', '七'),
                  '］デシ',
                ]),
                article('73', null, ['車', ruby('わ', '・'), ruby('く', '・'), '及び車体']),
                article('74', null, ['〔六・三・〇・', ruby('〇', '三・七'), '〕ウンデカニウム']),
                article('75', null, ['正犯を', ruby('幇', ''), '助した者']),
              ]
            ),
          ],
        },
        {
          tag: 'SupplProvision',
          attr: {},
          children: [
            { tag: 'SupplProvisionLabel', attr: {}, children: ['附　則'] },
            article(
              '1',
              ['（', ruby('勾', 'こう'), '留に関する経過措置）'],
              ['公布の日から施行する。']
            ),
          ],
        },
      ],
    },
  ],
};

vi.mock('../../services/egov-client.js', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../services/egov-client.js')>();
  const lawInfo = { law_id: LAW_ID, law_type: 'Act', law_num: LAW_NUM };
  return {
    ...mod,
    searchLaws: async (params: { law_title?: string }) => {
      const laws =
        params.law_title === TITLE
          ? [{ law_info: lawInfo, revision_info: { law_title: TITLE } }]
          : [];
      return { total_count: laws.length, count: laws.length, laws };
    },
    getLawData: async () => ({
      law_info: lawInfo,
      revision_info: { law_title: TITLE },
      law_full_text: LAW_TREE,
    }),
    getLawRevisions: async () => ({ law_info: lawInfo, revisions: [] }),
  };
});

// 差し替えの factory が上の定数を使うので、テスト対象は定数の初期化の後に読み込む
const { createServer } = await import('../../server.js');
const { _resetCachesForTest } = await import('../../services/law-service.js');

interface TextContent {
  type: 'text';
  text: string;
}

// biome-ignore lint/suspicious/noExplicitAny: tools/call の JSON を自由に読むため
type Json = any;

let client: Client;

async function call(name: string, args: Record<string, unknown>): Promise<Json> {
  const res = await client.callTool({ name, arguments: args });
  const content = res.content as TextContent[];
  const body = JSON.parse(content[0].text);
  if (res.isError === true) throw new Error(`unexpected error: ${JSON.stringify(body)}`);
  return body;
}

/** get_law の markdown のうち、条の見出しと条文の行（見出しの行と出典の後を除く） */
async function lawBody(articleNum: string): Promise<string> {
  const r = await call('get_law', { law_name: TITLE, article: articleNum });
  return r.markdown.split('\n---\n')[0];
}

beforeEach(async () => {
  _resetCachesForTest();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createServer();
  client = new Client({ name: 'houki-egov-test', version: '0.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
});

afterEach(async () => {
  await client.close();
});

describe('e-Gov 法令 API から取った条文のルビ（差分 20261214-api-text-ruby）', () => {
  it('SPEC-EGOV-COMMON-LAW-TEXT-001 get_law の markdown は、条の見出しと条文に読みを入れない', async () => {
    const body = await lawBody('62');
    expect(body).toContain('（幇助）');
    expect(body).toContain('正犯を幇助した者は、従犯とする。');
    expect(body).not.toContain('ほう');
  });

  it('SPEC-EGOV-COMMON-LAW-TEXT-001 get_law の目次は、章の見出しと条の見出しに読みを入れない', async () => {
    const r = await call('get_law', { law_name: TITLE, format: 'toc' });
    expect(r.markdown).toContain('第七章　瑕疵担保責任');
    expect(r.markdown).toContain('（幇助）');
    expect(r.markdown).not.toContain('かし');
    expect(r.markdown).not.toContain('ほう');
  });

  it('SPEC-EGOV-COMMON-LAW-TEXT-001 get_law_range は、markdown・articles[].caption・range.titles に読みを入れない', async () => {
    const r = await call('get_law_range', { law_name: TITLE, path: 'Chapter1' });
    expect(r.articles[0].caption).toBe('（幇助）');
    expect(r.markdown).toContain('正犯を幇助した者は、従犯とする。');
    expect(r.markdown).not.toContain('ほう');

    const r7 = await call('get_law_range', { law_name: TITLE, path: 'Chapter7' });
    expect(r7.range.titles).toEqual(['第七章　瑕疵担保責任']);
    expect(r7.markdown).not.toContain('かし');
  });

  it('SPEC-EGOV-COMMON-LAW-TEXT-001 get_toc は、toc[].title・markdown・条の見出しに読みを入れない', async () => {
    const r = await call('get_toc', { law_name: TITLE, suppl: 'full' });
    expect(r.toc[1].title).toBe('第七章　瑕疵担保責任');
    expect(r.toc[0].children[0].caption ?? r.toc[0].children[0].title).toContain('（幇助）');
    expect(r.markdown).toContain('第七章　瑕疵担保責任');
    expect(JSON.stringify(r)).not.toContain('かし');
    expect(JSON.stringify(r)).not.toContain('ほう');
    // 附則の中の条の見出し
    expect(JSON.stringify(r.suppl_provisions)).toContain('（勾留に関する経過措置）');
    expect(JSON.stringify(r.suppl_provisions)).not.toContain('こう');
  });

  it('SPEC-EGOV-COMMON-LAW-TEXT-001 verify_citations は、条の見出しに読みを入れない', async () => {
    const r = await call('verify_citations', { citations: [{ law_name: TITLE, article: '62' }] });
    expect(r.results[0].status).toBe('found');
    expect(r.results[0].article.caption).toBe('（幇助）');
  });

  it('SPEC-EGOV-COMMON-LAW-TEXT-001 傍点（ヽ）の Rt は入れない', async () => {
    const body = await lawBody('70');
    expect(body).toContain('（と畜場）');
    expect(body).toContain('と畜場法による。');
    expect(body).not.toContain('ヽ');
  });

  it('SPEC-EGOV-COMMON-LAW-TEXT-001 傍点（・）の Rt は入れない', async () => {
    expect(await lawBody('73')).toContain('車わく及び車体');
  });

  it('SPEC-EGOV-COMMON-LAW-TEXT-001 Rt の後ろにも字がある Ruby は、字だけを元の位置のまま返す', async () => {
    expect(await lawBody('71')).toContain('砒素及びその化合物');
  });

  it('SPEC-EGOV-COMMON-LAW-TEXT-001 空の Rt は入れない', async () => {
    expect(await lawBody('75')).toContain('正犯を幇助した者');
  });

  it('SPEC-EGOV-COMMON-LAW-TEXT-001 読みでも傍点でもない Rt（肩付きの数字）は、字のすぐ後ろに印を付けずに置く', async () => {
    expect(await lawBody('72')).toContain('トリシクロ［三・三・一三・一七］デシ');
  });

  it('SPEC-EGOV-COMMON-LAW-TEXT-001 「・」を含んでも数字のある Rt は、字のすぐ後ろに置く', async () => {
    expect(await lawBody('74')).toContain('〔六・三・〇・〇三・七〕ウンデカニウム');
  });

  it('SPEC-EGOV-COMMON-LAW-TEXT-002 get_law の format: "json" の data.node は、Ruby と Rt のノードをそのまま返す', async () => {
    const r = await call('get_law', {
      law_name: TITLE,
      article: '62',
      paragraph: 1,
      format: 'json',
    });
    const sentence = r.data.node.children[1].children[0];
    expect(sentence.tag).toBe('Sentence');
    expect(sentence.children).toEqual([
      '正犯を',
      { tag: 'Ruby', attr: {}, children: ['幇', { tag: 'Rt', attr: {}, children: ['ほう'] }] },
      '助した者は、従犯とする。',
    ]);
  });
});
