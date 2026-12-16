---
approved: 2026-12-17
pr: 143
implementation: none
targets: [db_schema]
---

# 変更: SPEC-EGOV-DB-SCHEMA-016 の例の取り込みの版を、0.22.1 の値（`'5'`）にする（egov #134 の続き）

- 対象: `specs/current/db_schema/spec.md` の SPEC-EGOV-DB-SCHEMA-016 の例
- 状態: 草案（承認待ち）。`implementation: none` なので、この仕様 PR の中で `specs/current/` に反映した（同じブランチの差分）
- 起こした日: 2026-12-17（JST）
- 起こした役: Spec Steward（#134 の受入テストを書く中で Test Designer が見つけた食い違い。shuji の「お願いします」（2026-12-17 03:02 JST）を受けて起こした）
- 対象 Issue: houki-egov-mcp #134（v0.22.1 で対応済み）
- 前提: main（`9a25a39`、v0.22.1）から切った。`specs/changes/` にほかの差分は無い。最初の草案（`18bcbfc`。`a97d407` から切り、「0.22.1 で一緒に取り込む」としていた）は main に入らないまま 0.22.1 が公開されたので、0.22.1 の後の main に載せ直し、`implementation: none` に変えた（2026-12-17 03:40 JST）
- 版: 上げない。0.22.1 の動きを例に書き写すだけで、コードもテストも変えない

## なぜ変えるか

`20261217-ingest-document-order`（v0.22.1）で、取り込みの版は 4 から 5 に上がった。SPEC-EGOV-DB-SCHEMA-016 の例は、版 2 の DB を `--bulk-download-everything` で作り直した後の `schema_meta` を「`schema_version = '3'` と `ingest_version = '4'` の 2 行」と書いており、v0.22.1 の動き（`'5'`）と食い違っている。

`20261217-ingest-document-order` を起こしたときは、SEARCH-FULLTEXT-001・045 の例だけを直し、016 の例を見落としていた（取り込みの版の数字を `grep` で探したときに、`'4'` の形を拾えていなかった）。この差分は 0.22.1 に含め損ねた。

## 変わる振る舞い

無い。v0.22.1 で決まり、実装されている取り込みの版（5）を、016 の例に書き写すだけ。016 の受入テスト（`src/spec-tests/20261003-db-cli/db_schema.test.ts`）は、v0.22.1 の実装で `String(CURRENT_INGEST_VERSION)` を使う形に直っており、`'5'` で通っている。

## 変わる仕様 ID

| 種類 | 仕様 ID |
| --- | --- |
| ADDED | なし |
| MODIFIED | SPEC-EGOV-DB-SCHEMA-016（例の `ingest_version` の値） |
| REMOVED | なし |

## 変わらない振る舞い

- 016 の本文（版 1・2 の DB を、取得に成功した後でだけ作り直すこと）
- SPEC-EGOV-DB-SCHEMA-030 の「0.22.0 の取り込みの版は `'4'`」と例、SPEC-EGOV-CLI-STATUS-015 の「0.22.0 は 4」、SPEC-EGOV-CLI-BULK-DOWNLOAD-039 の「0.22.0 は 4」と例。どれも 0.22.0 についての記述で、0.22.1 の後も正しいので直さない（`20261217-ingest-document-order` の「人が判断すること」5 と同じ考え方）

## 取り込みのとき

- `specs/current/db_schema/spec.md` の SPEC-EGOV-DB-SCHEMA-016 は、この仕様 PR の中で差分の spec.md の文に置き換えた（`implementation: none` のため）
- このフォルダーは、次の版の実装 PR の最終コミット（Publisher）で `specs/releases/<その版のタグ>/20261217-db-schema-016-ingest-version-5/` へ移し（`git mv`）、「状態」を取り込み済みにする（v0.21.2 の `20261214-law-text-attachments` と同じ扱い）

## 人が判断すること

1. **`implementation: none` にして、仕様 PR の中で current を直すこと。** 別の案は、`implementation: required` のまま次の版の実装 PR で取り込むことだが、実装もテストもすでに 0.22.1 で `'5'` になっていて、することが無い。**勧める: `implementation: none`**
2. **承認日。** front matter の `approved` と `pr` を、shuji がマージの前に書く

## 確かめた値

| 何を | 結果 | いつ・どうやって | 使った仕様 ID |
| --- | --- | --- | --- |
| current の例 | main `9a25a39` の 016 の例は `ingest_version = '4'`（SPEC-EGOV-DB-SCHEMA-030）の 2 行 | 2026-12-17 03:38 JST、main を読んだ | DB-SCHEMA-016 |
| 016 の受入テスト | `src/spec-tests/20261003-db-cli/db_schema.test.ts` の 171 行が `{ key: 'ingest_version', value: String(CURRENT_INGEST_VERSION) }`（v0.22.1 で直った） | 同上 | DB-SCHEMA-016 |
| 取り込みの版を直に書いた current の文 | 016 のほかは、DB-SCHEMA-030・CLI-STATUS-015・CLI-BULK-DOWNLOAD-039 の「0.22.0 は 4」だけ（SEARCH-FULLTEXT-001・045 は v0.22.1 で直った） | 2026-12-17 03:05 JST に `specs/current/` を `grep`（`'4'`・`は 4`・`: 4` の形） | — |
