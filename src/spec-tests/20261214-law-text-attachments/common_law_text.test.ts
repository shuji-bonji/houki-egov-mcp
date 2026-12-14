/**
 * 受入テスト: e-Gov 法令 API から取った条文のルビの扱い — 添付の置き場所と参照の読み取り
 * （差分 20261214-law-text-attachments、#127 の続き）
 *
 * 期待値の正本は specs/changes/20261214-law-text-attachments/specs/common_law_text/spec.md
 * （MODIFIED SPEC-EGOV-COMMON-LAW-TEXT-001 の、足した行）。実装は v0.21.2 のまま変えない。
 * e-Gov クライアント（`services/egov-client.js`）を `vi.mock` で差し替え、実際の e-Gov には触れない。
 * ツールは createServer() を InMemoryTransport でつなぎ、tools/call の応答を見る。
 */

import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LawNode } from '../../services/egov-client.js';

const LAW_ID = '999AC0000000003';
const TITLE = 'ルビ参照試験法';
const LAW_NUM = '令和七年法律第三号';
const REVISION_ID = `${LAW_ID}_20250401_000000000000000`;

/** 参照先。法令名にルビのある法令（激甚災害法） */
const GEKIJIN = {
  law_id: '337AC0000000150',
  law_num: '昭和三十七年法律第百五十号',
  title: '激甚災害に対処するための特別の財政援助等に関する法律',
};

/** ルビ。e-Gov の木の `{ tag: "Ruby", children: ["甚", { tag: "Rt", children: ["じん"] }] }` */
const ruby = (base: string, rt: string): LawNode => ({
  tag: 'Ruby',
  attr: {},
  children: [base, { tag: 'Rt', attr: {}, children: [rt] }],
});

type Inline = string | LawNode;

const article = (num: string, sentence: Inline[]): LawNode => ({
  tag: 'Article',
  attr: { Num: num },
  children: [
    { tag: 'ArticleTitle', attr: {}, children: [`第${num}条`] },
    {
      tag: 'Paragraph',
      attr: { Num: '1' },
      children: [
        { tag: 'ParagraphNum', attr: {}, children: [] },
        {
          tag: 'ParagraphSentence',
          attr: {},
          children: [{ tag: 'Sentence', attr: { Num: '1' }, children: sentence }],
        },
      ],
    },
  ],
});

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
            // 防災庁設置法 4 条 2 項の形（spec.md の例）
            article('4', [
              '激',
              ruby('甚', 'じん'),
              '災害に対処するための特別の財政援助等に関する法律（昭和三十七年法律第百五十号）第二条第一項の激',
              ruby('甚', 'じん'),
              '災害に関すること。',
            ]),
          ],
        },
        // 泡消火薬剤の技術上の規格を定める省令の別図第１の形（spec.md の例）
        {
          tag: 'AppdxFig',
          attr: {},
          children: [
            { tag: 'AppdxFigTitle', attr: {}, children: ['別図第１'] },
            {
              tag: 'RelatedArticleNum',
              attr: {},
              children: ['標準発', ruby('泡', 'ぽう'), 'ノズル（第１２条関係）'],
            },
            {
              tag: 'FigStruct',
              attr: {},
              children: [{ tag: 'Fig', attr: { src: './pict/2JH00000183351.jpg' }, children: [] }],
            },
          ],
        },
      ],
    },
  ],
};

vi.mock('../../services/egov-client.js', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../services/egov-client.js')>();
  const lawInfo = { law_id: LAW_ID, law_type: 'Act', law_num: LAW_NUM };
  const gekijinInfo = { law_id: GEKIJIN.law_id, law_type: 'Act', law_num: GEKIJIN.law_num };
  return {
    ...mod,
    searchLaws: async (params: { law_title?: string; law_num?: string }) => {
      const laws = [];
      if (params.law_title === TITLE) {
        laws.push({ law_info: lawInfo, revision_info: { law_title: TITLE } });
      }
      if (params.law_num === GEKIJIN.law_num || params.law_title === GEKIJIN.title) {
        laws.push({ law_info: gekijinInfo, revision_info: { law_title: GEKIJIN.title } });
      }
      return { total_count: laws.length, count: laws.length, laws };
    },
    getLawData: async () => ({
      law_info: lawInfo,
      revision_info: { law_title: TITLE, law_revision_id: REVISION_ID },
      law_full_text: LAW_TREE,
      attached_files_info: { image_data: '', attached_files: [] },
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

describe('e-Gov 法令 API から取った条文のルビ: 添付の置き場所と参照（差分 20261214-law-text-attachments）', () => {
  it('SPEC-EGOV-COMMON-LAW-TEXT-001 list_attachments の location.related_article に読みを入れない', async () => {
    const r = await call('list_attachments', { law_name: TITLE });
    expect(r.attachments[0].location).toEqual({
      tag: 'AppdxFig',
      title: '別図第１',
      related_article: '標準発泡ノズル（第１２条関係）',
    });
    expect(JSON.stringify(r)).not.toContain('ぽう');
  });

  it('SPEC-EGOV-COMMON-LAW-TEXT-001 get_article_references は、法令名にルビのある法令への参照を external として読み取る', async () => {
    const r = await call('get_article_references', { law_name: TITLE, article: '4' });
    const external = r.references.filter((x: Json) => x.kind === 'external');
    expect(external).toEqual([
      {
        kind: 'external',
        raw: '激甚災害に対処するための特別の財政援助等に関する法律（昭和三十七年法律第百五十号）第二条第一項',
        law_name: GEKIJIN.title,
        law_num: GEKIJIN.law_num,
        law_id: GEKIJIN.law_id,
        article: '2',
        paragraph: 1,
        resolved: true,
      },
    ]);
  });

  it('SPEC-EGOV-COMMON-LAW-TEXT-001 get_article_references は、法令番号の「第百五十号」と後ろの条を、同じ法令の中の参照にしない', async () => {
    const r = await call('get_article_references', { law_name: TITLE, article: '4' });
    expect(r.references.filter((x: Json) => x.kind === 'internal')).toEqual([]);
  });
});
