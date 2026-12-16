# 差分: db_schema（20261217-db-schema-016-ingest-version-5）

`specs/current/db_schema/spec.md` に対する差分です。見出しの単位で置き換えます。

- `MODIFIED` の `### SPEC-…` は、current の同じ ID の見出しから次の見出しの前までを、ここに書いた文で置き換える

## MODIFIED

### SPEC-EGOV-DB-SCHEMA-016 版 1・2 の DB は、`--bulk-download-everything` が取得に成功した後でだけ作り直す

`schema_meta` の `schema_version` が `1` または `2`（v0.18.x 以前で作った DB）のファイルは、`--bulk-download-everything` が全件の zip の取得に成功した後でだけ、`laws`・`articles`・`revisions_meta`・`sync_state`・`laws_fts`・`articles_fts` を消して版 3 のテーブルで作り直し、`schema_version` を `3` にしてから取り込む。取得に失敗したとき（SPEC-EGOV-CLI-BULK-DOWNLOAD-004）は、古い DB をそのまま残す。ほかの入口は版 1・2 の DB を作り直さない（SPEC-EGOV-DB-SCHEMA-025）。

例: `laws` に 1 行、`articles` に 2 行、`sync_state` に 1 行を入れた DB の `schema_version` を `2` に書き換え、法令 1 件（条 1 つ）の zip を返すようにして `--bulk-download-everything` を実行すると、終わった後の `schema_meta` は `schema_version = '3'` と `ingest_version = '5'`（0.22.1 の取り込みの版。SPEC-EGOV-DB-SCHEMA-030・SPEC-EGOV-CLI-BULK-DOWNLOAD-040）の 2 行、`laws` は zip の 1 行だけ、`articles` は 1 行、`sync_state` の列は SPEC-EGOV-DB-SCHEMA-020 の 5 つ。取得に HTTP 503 が返って終了コード 1 で終わったときは、`schema_version` は `2` のままで、`laws` の 1 行・`articles` の 2 行も残る（v0.21.2 までは、作り直した後の `schema_meta` は `schema_version = '3'` の 1 行だった。0.22.0 では `ingest_version` は `'4'` だった）。
