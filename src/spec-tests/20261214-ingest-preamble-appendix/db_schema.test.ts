/**
 * 差分 20261214-ingest-preamble-appendix の受入テスト: db_schema
 *
 * 期待値の正本は specs/changes/20261214-ingest-preamble-appendix/specs/db_schema/spec.md。
 * - ADDED: SPEC-EGOV-DB-SCHEMA-030（schema_meta に取り込みの版を ingest_version として持つ）
 */

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initSchema } from '../../db/schema.js';
import {
  CSV_YOKIN,
  captureOutput,
  lines,
  type Output,
  REV_YOKIN,
  runCliWith,
  setupEnv,
  snapshot,
  stubEgov,
  type TestEnv,
  XML_YOKIN,
  zipOf,
} from '../../test-helpers/cli-db-harness.js';
import {
  CURRENT_INGEST_VERSION,
  schemaMetaOf,
  seedLawsDb,
} from '../../test-helpers/ingest-preamble-appendix-fixture.js';

// biome-ignore lint/suspicious/noExplicitAny: 応答の形をテストで自由に辿るため
type AnyObj = Record<string, any>;

let env: TestEnv;
let out: Output;
let dbPath: string;

beforeEach(() => {
  env = setupEnv('td-ingest-preamble-schema-');
  out = captureOutput();
  dbPath = join(env.root, 'db', 'laws.db');
  process.env.HOUKI_EGOV_DB_PATH = dbPath;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
  env.restore();
});

describe('SPEC-EGOV-DB-SCHEMA-030 schema_meta の ingest_version', () => {
  it('SPEC-EGOV-DB-SCHEMA-030 --bulk-download-everything で作った DB の schema_meta は schema_version = 3 と ingest_version = 今の取り込みの版（0.22.1 は 5）の 2 行', async () => {
    stubEgov({ full: zipOf([CSV_YOKIN, REV_YOKIN, XML_YOKIN]) });
    expect((await runCliWith(['--bulk-download-everything'])).exitCode).toBe(0);
    expect(schemaMetaOf(dbPath)).toEqual([
      { key: 'ingest_version', value: String(CURRENT_INGEST_VERSION) },
      { key: 'schema_version', value: '3' },
    ]);
  });

  it('SPEC-EGOV-DB-SCHEMA-030 DB を作っただけの時点では ingest_version の行は無い', () => {
    mkdirSync(join(env.root, 'db'), { recursive: true });
    const db = new Database(dbPath);
    try {
      initSchema(db);
    } finally {
      db.close();
    }
    expect(schemaMetaOf(dbPath)).toEqual([{ key: 'schema_version', value: '3' }]);
  });

  it.each([
    ['行が無い', null],
    ['値が 3', '3'],
  ])(
    'SPEC-EGOV-DB-SCHEMA-030 ingest_version の%s DB も、版が同じ（3）の DB として表示し、引く',
    async (_label, v) => {
      await seedLawsDb(dbPath, v);
      const r = await runCliWith(['--status']);
      expect(r.exitCode).toBe(0);
      expect(lines(out.stdout)).toContain('  laws:     1 (版: 1)');
      expect(lines(out.stderr).some((l) => l.startsWith('[ERROR]'))).toBe(false);

      vi.resetModules();
      const { handleSearchFulltext } = await import('../../tools/handlers.js');
      const s = (await handleSearchFulltext({ keyword: '預金者' })) as AnyObj;
      expect(s.source).toBe('bulk');
      expect(s.count).toBeGreaterThan(0);
      expect(snapshot(dbPath).schemaVersion).toBe('3');
    }
  );

  it('SPEC-EGOV-DB-SCHEMA-030 ingest_version の行が無い DB にも --bulk-download-everything で取り込める（作り直しのエラーにならない）', async () => {
    await seedLawsDb(dbPath, null);
    stubEgov({ full: zipOf([CSV_YOKIN, REV_YOKIN, XML_YOKIN]) });
    expect((await runCliWith(['--bulk-download-everything'])).exitCode).toBe(0);
    expect(lines(out.stderr).some((l) => l.startsWith('[ERROR]'))).toBe(false);
    expect(snapshot(dbPath).laws).toBe(1);
  });

  it('SPEC-EGOV-DB-SCHEMA-030 --status と search_fulltext は ingest_version の行を作らず、書き換えない', async () => {
    await seedLawsDb(dbPath, null);
    const before = schemaMetaOf(dbPath);
    await runCliWith(['--status']);
    vi.resetModules();
    const { handleSearchFulltext } = await import('../../tools/handlers.js');
    await handleSearchFulltext({ keyword: '預金者' });
    expect(schemaMetaOf(dbPath)).toEqual(before);
  });
});
