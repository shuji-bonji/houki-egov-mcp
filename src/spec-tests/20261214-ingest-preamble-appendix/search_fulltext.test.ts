/**
 * 差分 20261214-ingest-preamble-appendix の受入テスト: search_fulltext
 *
 * 期待値の正本は specs/changes/20261214-ingest-preamble-appendix/specs/search_fulltext/spec.md。
 * - MODIFIED: SPEC-EGOV-SEARCH-FULLTEXT-001（応答に ingest・note・next_actions）・004（前文と附則の別表の条番号の表示）
 * - ADDED: SPEC-EGOV-SEARCH-FULLTEXT-045（取り込みが古い DB を引いたときの入れ直しの案内）
 *
 * 001・045 の例の取り込みの版の数字は、差分 20261217-ingest-document-order の MODIFIED（0.22.1 の値。4 → 5）に合わせた。
 *
 * DB の場所は環境変数で決め、vi.resetModules() の後にハンドラーを読み込む。HOME は一時ディレクトリの下
 * （<root>/home）にし、利用者の ~/.cache には触れない。e-Gov の法令検索（search_law への切り替え先）は
 * fetch を差し替えて 0 件を返す。
 */

import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  captureOutput,
  runCliWith,
  setupEnv,
  stubEgov,
  type TestEnv,
} from '../../test-helpers/cli-db-harness.js';
import {
  CONSTITUTION_LAW_ID,
  CURRENT_INGEST_VERSION,
  everythingCommand,
  fullZip,
  reingestNextActions,
  reingestNote,
  SHINRIN_LAW_ID,
  SHINRINZEI_LAW_ID,
  schemaMetaOf,
  seedLawsDb,
  UNYU_LAW_ID,
} from '../../test-helpers/ingest-preamble-appendix-fixture.js';

// biome-ignore lint/suspicious/noExplicitAny: 応答の形をテストで自由に辿るため
type AnyObj = Record<string, any>;

let env: TestEnv;
let home: string;

function stubSearchLaw(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify({ total_count: 0, count: 0, laws: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
    )
  );
}

beforeEach(() => {
  env = setupEnv('td-ingest-preamble-sf-');
  home = join(env.root, 'home');
  captureOutput();
  stubSearchLaw();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
  env.restore();
});

async function search(keyword: string): Promise<AnyObj> {
  vi.resetModules();
  const { handleSearchFulltext } = await import('../../tools/handlers.js');
  return (await handleSearchFulltext({ keyword })) as AnyObj;
}

/** 既定の場所（$HOME/.cache/houki-egov-mcp/laws.db）のフォルダーを作ってパスを返す */
function defaultDb(): string {
  const dir = join(home, '.cache', 'houki-egov-mcp');
  mkdirSync(dir, { recursive: true });
  return join(dir, 'laws.db');
}

const DEFAULT_SHOWN_PATH = '~/.cache/houki-egov-mcp/laws.db';

/** 説明用の 5 法令を --bulk-download-everything で既定の場所の DB に取り込む */
async function bulkEverythingToDefault(): Promise<void> {
  defaultDb();
  stubEgov({ full: fullZip() });
  expect((await runCliWith(['--bulk-download-everything'])).exitCode).toBe(0);
  vi.unstubAllGlobals();
  stubSearchLaw();
}

function articleHit(r: AnyObj, lawId: string): AnyObj | undefined {
  return (r.hits as AnyObj[]).find((h) => h.match_type === 'article' && h.law_id === lawId);
}

describe('SPEC-EGOV-SEARCH-FULLTEXT-004 前文と附則の別表の条番号の表示（0.22.0 で入れ直した DB）', () => {
  beforeEach(async () => {
    await bulkEverythingToDefault();
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-004 前文に当たったヒットは article_num 前文、caption null、chapter_path 前文', async () => {
    const r = await search('正当に選挙された国会における代表者');
    expect(r.source).toBe('bulk');
    expect(articleHit(r, CONSTITUTION_LAW_ID)).toMatchObject({
      article_num: '前文',
      caption: null,
      chapter_path: '前文',
    });
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-004 附則の別表に当たったヒットは article_num 附則(1) 別表(1)、caption 附則別表、chapter_path 附　則', async () => {
    const r = await search('営業用バスの標準軽油使用量');
    expect(r.source).toBe('bulk');
    expect(articleHit(r, UNYU_LAW_ID)).toMatchObject({
      article_num: '附則(1) 別表(1)',
      caption: '附則別表',
      chapter_path: '附　則',
    });
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-004 附則の様式と付録も 附則(<n>) 別表(<附則の中での番号>) と書き、題は caption に入る', async () => {
    const style = await search('船舶の名称を書く');
    expect(articleHit(style, UNYU_LAW_ID)).toMatchObject({
      article_num: '附則(3) 別表(3)',
      caption: '附則第一号様式',
    });
    const table = await search('有害液体物質の区分');
    expect(articleHit(table, UNYU_LAW_ID)).toMatchObject({
      article_num: '附則(3) 別表(2)',
      caption: '附則別表第二',
    });
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-004 条の無い附則の別表は 附則(2) 別表(1)、段落の行は今までどおり 附則(2)', async () => {
    const table = await search('水素イオン濃度');
    expect(articleHit(table, UNYU_LAW_ID)?.article_num).toBe('附則(2) 別表(1)');
    const intro = await search('運輸事業の振興の助成に関する法律施行規則 第二の附則');
    expect(articleHit(intro, UNYU_LAW_ID)?.article_num).toBe('附則(2)');
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-004 本則の書式と付録は 別表(<番号>) と書き、題は caption に入る', async () => {
    const format = await search('施設の名称を書く');
    expect(articleHit(format, SHINRIN_LAW_ID)).toMatchObject({
      article_num: '別表(3)',
      caption: '別記書式',
    });
    const fmt3 = await search('納付者の氏名');
    expect(articleHit(fmt3, SHINRINZEI_LAW_ID)).toMatchObject({
      article_num: '別表(3)',
      caption: '別紙書式第三',
    });
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-004 本則の条と附則の条の表示は今までどおり', async () => {
    const main = await search('天皇は、日本国の象徴である');
    expect(articleHit(main, CONSTITUTION_LAW_ID)?.article_num).toBe('1');
    const suppl = await search('交付金の額は、附則別表により算定する');
    expect(articleHit(suppl, UNYU_LAW_ID)?.article_num).toBe('附則(1) 2');
  });
});

describe('SPEC-EGOV-SEARCH-FULLTEXT-001 応答のフィールド', () => {
  it('SPEC-EGOV-SEARCH-FULLTEXT-001 0.22.1 の --bulk-download-everything で作った DB では ingest が { db_version: 5, current_version: 5, outdated: false } で、note と next_actions のキーは無い', async () => {
    await bulkEverythingToDefault();
    const r = await search('正当に選挙された国会における代表者');
    expect(r).toMatchObject({
      keyword: '正当に選挙された国会における代表者',
      source: 'bulk',
    });
    expect(r.count).toBe(r.hits.length);
    expect(r).toHaveProperty('freshness');
    expect(r).toHaveProperty('filters');
    expect(r.ingest).toEqual({ db_version: 5, current_version: 5, outdated: false });
    expect(r).not.toHaveProperty('note');
    expect(r).not.toHaveProperty('next_actions');
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-001 取り込みが古い DB を引いたときだけ note と next_actions が付く', async () => {
    await seedLawsDb(defaultDb(), null);
    const r = await search('預金者');
    expect(r.source).toBe('bulk');
    expect(r).toHaveProperty('ingest');
    expect(r).toHaveProperty('note');
    expect(r).toHaveProperty('next_actions');
  });
});

describe('SPEC-EGOV-SEARCH-FULLTEXT-045 houki-egov-mcp を更新する前に取り込んだ DB の入れ直しの案内', () => {
  const command = everythingCommand();

  it('SPEC-EGOV-SEARCH-FULLTEXT-045 記録の無い DB（0.21.2 で作った DB）では、結果を返したうえで ingest・note・next_actions を足す', async () => {
    await seedLawsDb(defaultDb(), null);
    const r = await search('預金者');
    expect(r.source).toBe('bulk');
    expect(r.count).toBeGreaterThan(0);
    expect(r.hits.length).toBe(r.count);
    expect(r.ingest).toEqual({
      db_version: null,
      current_version: CURRENT_INGEST_VERSION,
      outdated: true,
    });
    expect(r.note).toBe(reingestNote(DEFAULT_SHOWN_PATH, command));
    expect(r.next_actions).toEqual(reingestNextActions(command));
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-045 note は「このローカル DB (~/.cache/houki-egov-mcp/laws.db) は、houki-egov-mcp を更新する前に取り込んだものです。」で始まり、案内のコマンドを含み、版の数字と「版」の語を含まない', async () => {
    await seedLawsDb(defaultDb(), null);
    const r = await search('預金者');
    expect(
      (r.note as string).startsWith(
        'このローカル DB (~/.cache/houki-egov-mcp/laws.db) は、houki-egov-mcp を更新する前に取り込んだものです。'
      )
    ).toBe(true);
    expect(r.note).toContain(
      'npx -y @shuji-bonji/houki-egov-mcp@latest --bulk-download-everything'
    );
    expect(r.note).not.toContain('版');
    expect(r.note).not.toMatch(/INGEST_VERSION|ingest_version/);
    expect(r.next_actions[0].action).toBe('bulk_download_everything');
    expect(r.next_actions[0].example.command).toBe(
      'npx -y @shuji-bonji/houki-egov-mcp@latest --bulk-download-everything'
    );
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-045 ヒットが 0 件のときも同じ ingest・note・next_actions を返し、search_law には切り替えない', async () => {
    await seedLawsDb(defaultDb(), null);
    const r = await search('営業用バスの標準軽油使用量');
    expect(r.source).toBe('bulk');
    expect(r.count).toBe(0);
    expect(r.ingest).toEqual({
      db_version: null,
      current_version: CURRENT_INGEST_VERSION,
      outdated: true,
    });
    expect(r.note).toBe(reingestNote(DEFAULT_SHOWN_PATH, command));
    expect(r.next_actions).toEqual(reingestNextActions(command));
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-045 記録が 3 の DB は db_version 3・outdated true で、同じ案内を返す', async () => {
    await seedLawsDb(defaultDb(), '3');
    const r = await search('預金者');
    expect(r.ingest).toEqual({
      db_version: 3,
      current_version: CURRENT_INGEST_VERSION,
      outdated: true,
    });
    expect(r.note).toBe(reingestNote(DEFAULT_SHOWN_PATH, command));
    expect(r.next_actions).toEqual(reingestNextActions(command));
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-045 記録が整数として読めない DB は、記録が無いときと同じに db_version null・outdated true', async () => {
    await seedLawsDb(defaultDb(), 'abc');
    const r = await search('預金者');
    expect(r.source).toBe('bulk');
    expect(r.ingest).toEqual({
      db_version: null,
      current_version: CURRENT_INGEST_VERSION,
      outdated: true,
    });
    expect(r.note).toBe(reingestNote(DEFAULT_SHOWN_PATH, command));
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-045 記録が 4 の DB（0.22.0 で作った DB）を 0.22.1 で引くと、db_version 4・current_version 5・outdated true で、同じ案内を返す', async () => {
    await seedLawsDb(defaultDb(), '4');
    const r = await search('預金者');
    expect(r.source).toBe('bulk');
    expect(r.count).toBeGreaterThan(0);
    expect(r.ingest).toEqual({ db_version: 4, current_version: 5, outdated: true });
    expect(r.note).toBe(reingestNote(DEFAULT_SHOWN_PATH, command));
    expect(r.next_actions).toEqual(reingestNextActions(command));
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-045 記録が 5 の DB（0.22.1 で入れ直した DB）は outdated false で、note と next_actions のキーを置かない', async () => {
    await seedLawsDb(defaultDb(), '5');
    const r = await search('預金者');
    expect(r.ingest).toEqual({ db_version: 5, current_version: 5, outdated: false });
    expect(r).not.toHaveProperty('note');
    expect(r).not.toHaveProperty('next_actions');
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-045 記録が 6 の DB（取り込みの版が 6 の houki-egov-mcp で作った DB）は outdated false で、note と next_actions のキーを置かない', async () => {
    await seedLawsDb(defaultDb(), '6');
    const r = await search('預金者');
    expect(r.ingest).toEqual({ db_version: 6, current_version: 5, outdated: false });
    expect(r).not.toHaveProperty('note');
    expect(r).not.toHaveProperty('next_actions');
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-045 HOUKI_EGOV_DB_PATH（ホームディレクトリの外）で DB の場所を決めたときは、note のパスはそのまま、コマンドは同じ変数を前に付けた形', async () => {
    const dbPath = join(env.root, 'elsewhere', 'laws.db');
    process.env.HOUKI_EGOV_DB_PATH = dbPath;
    await seedLawsDb(dbPath, null);
    const r = await search('預金者');
    const prefixed = everythingCommand(dbPath);
    expect(r.note).toBe(reingestNote(dbPath, prefixed));
    expect(r.next_actions).toEqual(reingestNextActions(prefixed));
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-045 search_fulltext は取り込みの版の記録を作らず、書き換えない（SPEC-EGOV-SEARCH-FULLTEXT-039）', async () => {
    const dbPath = defaultDb();
    await seedLawsDb(dbPath, null);
    const before = schemaMetaOf(dbPath);
    await search('預金者');
    expect(schemaMetaOf(dbPath)).toEqual(before);

    await seedLawsDb(join(env.root, 'other', 'laws.db'), '3');
    process.env.HOUKI_EGOV_DB_PATH = join(env.root, 'other', 'laws.db');
    const before3 = schemaMetaOf(process.env.HOUKI_EGOV_DB_PATH);
    await search('預金者');
    expect(schemaMetaOf(process.env.HOUKI_EGOV_DB_PATH)).toEqual(before3);
  });

  it('SPEC-EGOV-SEARCH-FULLTEXT-045 DB を引かずに search_law に切り替えた応答（source api-fallback）には ingest を置かない', async () => {
    const dbPath = join(home, '.cache', 'houki-egov-mcp', 'laws.db');
    expect(existsSync(dbPath)).toBe(false);
    const r = await search('預金者');
    expect(r.source).toBe('api-fallback');
    expect(r).not.toHaveProperty('ingest');
  });
});
