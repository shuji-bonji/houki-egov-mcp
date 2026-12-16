/**
 * 差分 20261214-ingest-preamble-appendix の受入テスト: cli_status
 *
 * 期待値の正本は specs/changes/20261214-ingest-preamble-appendix/specs/cli_status/spec.md。
 * - ADDED: SPEC-EGOV-CLI-STATUS-015（houki-egov-mcp を更新する前に取り込んだ DB には [WARN] で全件の取り込みを案内する）
 *
 * 今日（日本時間）は vi.useFakeTimers({ toFake: ['Date'] }) で固定する。--status はネットワークに出ない。
 */

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initSchema } from '../../db/schema.js';
import {
  captureOutput,
  lines,
  type Output,
  runCliWith,
  seedVersionedDb,
  setupEnv,
  stubEgov,
  type TestEnv,
} from '../../test-helpers/cli-db-harness.js';
import {
  CURRENT_INGEST_VERSION,
  everythingCommand,
  reingestWarnLine,
  schemaMetaOf,
  seedLawsDb,
  setIngestVersion,
} from '../../test-helpers/ingest-preamble-appendix-fixture.js';
import {
  indexesInOrder,
  insertRevision,
  seedDb,
  warnLine,
} from '../../test-helpers/redistributed-revisions-cli.js';

let env: TestEnv;
let out: Output;
let dbPath: string;
let egov: ReturnType<typeof stubEgov>;

beforeEach(() => {
  env = setupEnv('td-ingest-preamble-status-');
  out = captureOutput();
  dbPath = join(env.root, 'db', 'laws.db');
  process.env.HOUKI_EGOV_DB_PATH = dbPath;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-16T03:00:00.000Z'));
  egov = stubEgov({});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
  env.restore();
});

function hasReingestWarn(stdout: string[]): boolean {
  return stdout.some((l) => l.startsWith('[WARN] この DB は、houki-egov-mcp を更新する前に'));
}

describe('SPEC-EGOV-CLI-STATUS-015 houki-egov-mcp を更新する前に取り込んだ DB の [WARN]', () => {
  it('SPEC-EGOV-CLI-STATUS-015 記録の無い DB（0.21.2 で作った DB）では、同期の欄の後の最後の行に [WARN] を標準出力に出して exit 0', async () => {
    await seedLawsDb(dbPath, null, '2026-12-16');
    const r = await runCliWith(['--status']);

    expect(r.exitCode).toBe(0);
    const stdout = lines(out.stdout);
    const [, warn] = indexesInOrder(stdout, [
      '    staleness:       fresh',
      reingestWarnLine(everythingCommand(dbPath)),
    ]);
    expect(warn).toBe(stdout.length - 1);
    expect(lines(out.stderr)).toEqual([]);
    expect(egov.fn).not.toHaveBeenCalled();
  });

  it('SPEC-EGOV-CLI-STATUS-015 環境変数を付けずに既定の場所の DB で実行すると、コマンドは npx -y @shuji-bonji/houki-egov-mcp@latest --bulk-download-everything', async () => {
    delete process.env.HOUKI_EGOV_DB_PATH;
    const defaultPath = join(env.root, 'home', '.cache', 'houki-egov-mcp', 'laws.db');
    await seedLawsDb(defaultPath, null, '2026-12-16');
    const r = await runCliWith(['--status']);

    expect(r.exitCode).toBe(0);
    expect(lines(out.stdout)).toContain(
      '[WARN] この DB は、houki-egov-mcp を更新する前に取り込んだものです。検索に出ない部分があることがあります。npx -y @shuji-bonji/houki-egov-mcp@latest --bulk-download-everything を 1 回実行すると取り込み直します（全件の zip 約 290 MB を取得します）'
    );
  });

  it('SPEC-EGOV-CLI-STATUS-015 [WARN] の行には「版」の語も取り込みの版の数字も入れない', async () => {
    await seedLawsDb(dbPath, '3', '2026-12-16');
    await runCliWith(['--status']);
    const warn = lines(out.stdout).find((l) =>
      l.startsWith('[WARN] この DB は、houki-egov-mcp を更新する前に')
    );
    expect(warn).toBe(reingestWarnLine(everythingCommand(dbPath)));
    expect(warn).not.toContain('版');
  });

  it('SPEC-EGOV-CLI-STATUS-015 記録が今の版より小さい（3）DB でも出す', async () => {
    await seedLawsDb(dbPath, '3', '2026-12-16');
    const r = await runCliWith(['--status']);
    expect(r.exitCode).toBe(0);
    expect(lines(out.stdout)).toContain(reingestWarnLine(everythingCommand(dbPath)));
  });

  it('SPEC-EGOV-CLI-STATUS-015 記録が整数として読めない DB は、記録が無いときと同じに出す', async () => {
    await seedLawsDb(dbPath, 'abc', '2026-12-16');
    const r = await runCliWith(['--status']);
    expect(r.exitCode).toBe(0);
    expect(lines(out.stdout)).toContain(reingestWarnLine(everythingCommand(dbPath)));
  });

  it('SPEC-EGOV-CLI-STATUS-015 記録が 4 の DB（0.22.0 で作った DB）は、0.22.1 では今の版より小さいので出す', async () => {
    await seedLawsDb(dbPath, '4', '2026-12-16');
    const r = await runCliWith(['--status']);
    expect(r.exitCode).toBe(0);
    expect(lines(out.stdout)).toContain(reingestWarnLine(everythingCommand(dbPath)));
  });

  it('SPEC-EGOV-CLI-STATUS-015 記録が今の版と同じ DB と、今の版より大きい DB では出さない', async () => {
    await seedLawsDb(dbPath, String(CURRENT_INGEST_VERSION), '2026-12-16');
    expect((await runCliWith(['--status'])).exitCode).toBe(0);
    expect(hasReingestWarn(lines(out.stdout))).toBe(false);

    out.stdout.length = 0;
    setIngestVersion(dbPath, String(CURRENT_INGEST_VERSION + 1));
    expect((await runCliWith(['--status'])).exitCode).toBe(0);
    expect(hasReingestWarn(lines(out.stdout))).toBe(false);
  });

  it('SPEC-EGOV-CLI-STATUS-015 同期の状態が無い DB でも、laws に 1 行以上あれば出す', async () => {
    await seedLawsDb(dbPath, null);
    const r = await runCliWith(['--status']);
    expect(r.exitCode).toBe(0);
    const stdout = lines(out.stdout);
    expect(stdout[stdout.length - 1]).toBe(reingestWarnLine(everythingCommand(dbPath)));
  });

  it('SPEC-EGOV-CLI-STATUS-015 laws が 0 行の DB では出さない', async () => {
    mkdirSync(join(env.root, 'db'), { recursive: true });
    const db = new Database(dbPath);
    try {
      initSchema(db);
    } finally {
      db.close();
    }
    const r = await runCliWith(['--status']);
    expect(r.exitCode).toBe(0);
    expect(hasReingestWarn(lines(out.stdout))).toBe(false);
  });

  it('SPEC-EGOV-CLI-STATUS-015 DB が無いとき（SPEC-EGOV-CLI-STATUS-010）は出さない', async () => {
    const r = await runCliWith(['--status']);
    expect(r.exitCode).toBe(0);
    expect(hasReingestWarn(lines(out.stdout))).toBe(false);
  });

  it('SPEC-EGOV-CLI-STATUS-015 版が合わない DB（SPEC-EGOV-CLI-STATUS-011）では出さない', async () => {
    mkdirSync(join(env.root, 'db'), { recursive: true });
    seedVersionedDb(dbPath, '2');
    const r = await runCliWith(['--status']);
    expect(r.exitCode).toBe(1);
    expect(hasReingestWarn(lines(out.stdout))).toBe(false);
    expect(hasReingestWarn(lines(out.stderr))).toBe(false);
  });

  it('SPEC-EGOV-CLI-STATUS-015 未施行のままの版の [WARN]（SPEC-EGOV-CLI-STATUS-012）があれば、その後に出す', async () => {
    await seedDb(dbPath, {
      fill: (db) => insertRevision(db, 'OLD_20261201_A', 'UnEnforced', '2026-12-01'),
      lastSyncDate: '2026-12-15',
    });
    setIngestVersion(dbPath, null);
    const r = await runCliWith(['--status']);

    expect(r.exitCode).toBe(0);
    const stdout = lines(out.stdout);
    const [hint, warn012, warn015] = indexesInOrder(stdout, [
      '  差分を取り込むには --sync を実行してください',
      warnLine('2026-12-15', 1, dbPath),
      reingestWarnLine(everythingCommand(dbPath)),
    ]);
    expect(warn012).toBe((hint as number) + 1);
    expect(warn015).toBe((warn012 as number) + 1);
    expect(warn015).toBe(stdout.length - 1);
  });

  it('SPEC-EGOV-CLI-STATUS-015 --status は取り込みの版の記録を作らず、書き換えない', async () => {
    await seedLawsDb(dbPath, null, '2026-12-16');
    const before = schemaMetaOf(dbPath);
    await runCliWith(['--status']);
    expect(schemaMetaOf(dbPath)).toEqual(before);

    setIngestVersion(dbPath, '3');
    const before3 = schemaMetaOf(dbPath);
    await runCliWith(['--status']);
    expect(schemaMetaOf(dbPath)).toEqual(before3);
  });
});
