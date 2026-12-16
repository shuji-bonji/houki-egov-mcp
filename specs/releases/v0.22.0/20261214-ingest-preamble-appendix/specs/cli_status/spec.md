# 差分: cli_status（20261214-ingest-preamble-appendix）

`specs/current/cli_status/spec.md` に対する差分です。見出しの単位で置き換えます。

- `ADDED` の `### SPEC-…` は、current の「できること」の末尾に足す
- 冒頭の「関連する Issue」に `houki-egov-mcp #133（0.22.0）` を足す

## ADDED

### SPEC-EGOV-CLI-STATUS-015 houki-egov-mcp を更新する前に取り込んだ DB には `[WARN]` で全件の取り込みを案内する

版が同じ DB（SPEC-EGOV-DB-SCHEMA-025）で、`laws` に 1 行以上あり、取り込みの版の記録（SPEC-EGOV-DB-SCHEMA-030）が無いか、この houki-egov-mcp の取り込みの版（0.22.0 は 4）より小さいときは、SPEC-EGOV-CLI-STATUS-005 の行と、その後の警告・案内（004・007・012）の後に、標準出力に次の 1 行を出す。終了コードは 0 のまま変えない。標準エラー出力には出さない。`<コマンド>` は `--bulk-download-everything` を付けた案内のコマンド（SPEC-EGOV-DB-SCHEMA-029）。記録が整数として読めないときは、記録が無いときと同じに扱う。この行には、取り込みの版の数字も「版」という語も入れない（利用者が読む文に「版」を使わない。SPEC-EGOV-SEARCH-FULLTEXT-045 の `note` と同じ考え方。数字は `search_fulltext` の `ingest` で分かる）。

```
[WARN] この DB は、houki-egov-mcp を更新する前に取り込んだものです。検索に出ない部分があることがあります。<コマンド> を 1 回実行すると取り込み直します（全件の zip 約 290 MB を取得します）
```

記録が今の版と同じとき、今の版より大きいとき、`laws` が 0 行のとき、DB が無いとき（010）、版が合わないとき（011）、DB を開けないとき（006）は出さない。DB には書き込まない。ネットワークには出ない。

例: 0.21.2 で作った DB（記録が無い）に、環境変数を付けずに 0.22.0 の `--status` を実行すると、同期の欄の後に `[WARN] この DB は、houki-egov-mcp を更新する前に取り込んだものです。検索に出ない部分があることがあります。npx -y @shuji-bonji/houki-egov-mcp@latest --bulk-download-everything を 1 回実行すると取り込み直します（全件の zip 約 290 MB を取得します）` を出して終了コード 0。0.22.0 の `--bulk-download-everything` で入れ直した後は、この行を出さない。
