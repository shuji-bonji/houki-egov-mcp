# 差分: db_schema（20261214-ingest-preamble-appendix）

`specs/current/db_schema/spec.md` に対する差分です。見出しの単位で置き換えます。

- `ADDED` の `### SPEC-…` は、current の「できること」の末尾に足す
- 冒頭の「関連する Issue」に `houki-egov-mcp #133（0.22.0）` を足す

## ADDED

### SPEC-EGOV-DB-SCHEMA-030 `schema_meta` に取り込みの版を `ingest_version` として持つ

`schema_meta` テーブルは、スキーマの版（`schema_version`。SPEC-EGOV-DB-SCHEMA-001）のほかに、取り込みの版を `key = 'ingest_version'` の行で持つ。

- `value` は整数を文字列にしたもの。0.22.0 の取り込みの版は `'4'`
- この行を書くのは、`--bulk-download-everything` が全件の取り込みを終えたときだけ（SPEC-EGOV-CLI-BULK-DOWNLOAD-039）。DB を作っただけの時点では、この行は無い
- この行が無い DB は、0.21.2 以前の houki-egov-mcp で取り込んだ DB か、まだ全件の取り込みが終わっていない DB
- この行を足しても、スキーマの版（3）は変えない。スキーマの版が 3 で、この行が無い DB と、値が今の版と違う DB は、SPEC-EGOV-DB-SCHEMA-025 の「版が同じ（3）」の DB として、今までどおり取り込み、表示し、引く
- `--status` と `search_fulltext` は、この行を読むだけで、作らず書き換えない（SPEC-EGOV-DB-SCHEMA-025）

例: 0.22.0 の `--bulk-download-everything` で作った DB の `schema_meta` は、`schema_version = '3'` と `ingest_version = '4'` の 2 行。0.21.2 で作った DB の `schema_meta` は `schema_version = '3'` の 1 行だけ（2026-12-14 17:46 JST に、同日 0.21.1 で入れ直した手元の DB で確かめた）で、0.22.0 の `search_fulltext` はこの DB を引いたうえで入れ直しを案内する（SPEC-EGOV-SEARCH-FULLTEXT-045）。
