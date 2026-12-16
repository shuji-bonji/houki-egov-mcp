---
approved: 2026-12-17
pr: 139
implementation: required
targets: [db_schema]
---

# 変更: SPEC-EGOV-DB-SCHEMA-016 の例の `schema_meta` を、取り込みの版の行を含む 2 行にする（egov #133 の続き）

- 対象: `specs/current/db_schema/spec.md` の SPEC-EGOV-DB-SCHEMA-016 の例
- 状態: 取り込み済み（v0.22.0）
- 起こした日: 2026-12-17（JST）
- 起こした役: Test Designer（実装 PR 1 本目の受入テストを直す中で見つけた食い違い。shuji の「進めてください」（2026-12-17 00:52 JST）を受けて起こした）
- 対象 Issue: houki-egov-mcp #133
- 前提: main（`09fa6f2`）から切った。`specs/changes/` には、承認済みの `20261214-ingest-preamble-appendix`・`20261214-read-preamble-suppl-appendix` がある
- 対になる差分: `20261214-ingest-preamble-appendix`（SPEC-EGOV-DB-SCHEMA-030 を足した差分）。同じ版（0.22.0）で取り込む
- 版: この差分だけでは上げない。0.22.0 の取り込みで一緒に `specs/current/` に入れる

## なぜ変えるか

SPEC-EGOV-DB-SCHEMA-030（承認済み、0.22.0）は、`--bulk-download-everything` が全件の取り込みを終えたときに、`schema_meta` に `ingest_version` の行を書くと決めた。SPEC-EGOV-DB-SCHEMA-016 の例は、版 2 の DB を `--bulk-download-everything` で作り直した後の `schema_meta` を「`schema_version = '3'` の 1 行」と書いており、0.22.0 では 030 と食い違う。

実装 PR 1 本目（ブランチ `feat/20261214-ingest-preamble-appendix`、実装 `969c92b`）で、016 の受入テスト（`src/spec-tests/20261003-db-cli/db_schema.test.ts`）が、この例のとおり 1 行を求めて落ちた。受入テストは同じブランチの `2a9c527` で 2 行に直してある。

## 変わる振る舞い

無い。SPEC-EGOV-DB-SCHEMA-030 で決めた振る舞いを、016 の例に書き写すだけ。コードは `20261214-ingest-preamble-appendix` の実装のほかに変えない。

## 変わる仕様 ID

| 種類 | 仕様 ID |
| --- | --- |
| ADDED | なし |
| MODIFIED | SPEC-EGOV-DB-SCHEMA-016（例の `schema_meta` の行） |
| REMOVED | なし |

## 変わらない振る舞い

- 016 の本文（版 1・2 の DB を、取得に成功した後でだけ作り直すこと）
- SPEC-EGOV-DB-SCHEMA-001 の文（`schema_version = '3'` の行を記録する）。001 は行の数を書いていないので直さない。001 の受入テストの名前の「1 行」は `2a9c527` で外した

## 取り込みのとき（Publisher）

- `specs/current/db_schema/spec.md` の SPEC-EGOV-DB-SCHEMA-016 を、差分の spec.md の文で置き換える
- `20261214-ingest-preamble-appendix` と同じく、このフォルダーを `specs/releases/v0.22.0/20261216-db-schema-016-ingest-version/` へ移し（`git mv`）、「状態」を取り込み済みにする

## 人が判断すること

1. **承認日。** front matter の `approved` と `pr` を、shuji がマージの前に書く

## 確かめた値

| 何を | 結果 | いつ・どうやって | 使った仕様 ID |
| --- | --- | --- | --- |
| 016 の受入テストの失敗 | `schema_meta` が `ingest_version = '4'`・`schema_version = '3'` の 2 行で、1 行を求める期待値と食い違う | 2026-12-17 00:55 JST 頃、クラウドのコンテナで `feat/20261214-ingest-preamble-appendix`（`969c92b`）の全テストを実行 | DB-SCHEMA-016・030 |
| 直した後のテスト | 1,456 件すべて通る | 同上、`2a9c527` | DB-SCHEMA-001・016・030 |
