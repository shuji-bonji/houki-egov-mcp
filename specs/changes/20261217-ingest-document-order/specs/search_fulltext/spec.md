# 差分: search_fulltext（20261217-ingest-document-order）

`specs/current/search_fulltext/spec.md` に対する差分です。見出しの単位で置き換えます。この差分は、0.22.0 の差分 `20261214-ingest-preamble-appendix` が `specs/current/` に取り込まれた後の current に当てます。

- `MODIFIED` の `### SPEC-…` は、current の同じ ID の見出しから次の見出しの前までを、ここに書いた文で置き換える
- 冒頭の「関連する Issue」に `houki-egov-mcp #134（0.22.1）` を足す
- 直すのは、例と表の中の取り込みの版の数字だけ。振る舞いは 0.22.0 と同じで、取り込みの版が 5 になったことで例の値が変わる

## MODIFIED

### SPEC-EGOV-SEARCH-FULLTEXT-001 ローカル DB に条があれば DB を引いて返す

ローカル DB に条が 1 件以上入っているときは、DB を引いて次のフィールドを持つ応答を返す。

| フィールド                                         | 内容                                                                        |
| -------------------------------------------------- | --------------------------------------------------------------------------- |
| `keyword`                                          | 前後の空白を除いた `keyword`                                                |
| `source`                                           | `bulk`                                                                      |
| `count`                                            | `hits` の件数                                                               |
| `hits`                                             | ヒットの配列（SPEC-EGOV-SEARCH-FULLTEXT-003・009）                          |
| `freshness`                                        | DB の鮮度（SPEC-EGOV-SEARCH-FULLTEXT-023）                                  |
| `filters`                                          | `law_type`（渡した値か `null`）と `domain`（SPEC-EGOV-SEARCH-FULLTEXT-022） |
| `expanded_keywords` / `law_scope` / `short_tokens` | 該当するときだけ付く（SPEC-EGOV-SEARCH-FULLTEXT-007・012・017〜021）        |
| `ingest`                                           | DB の取り込みの版（SPEC-EGOV-SEARCH-FULLTEXT-045）                          |
| `note` / `next_actions`                            | 取り込みが古い DB を引いたときだけ付く（SPEC-EGOV-SEARCH-FULLTEXT-045）     |

例: 消費税法の第30条と第30条の2に「適格請求書」がある DB で `{ keyword: "適格請求書" }` を渡すと、`source: "bulk"`、`count: 2`、`hits[0].law_title: "消費税法"` を返す。0.22.1 の `--bulk-download-everything` で作った DB なら、`ingest` は `{ db_version: 5, current_version: 5, outdated: false }` で、`note` と `next_actions` のキーは無い（v0.21.2 までは `ingest` のキーが無かった。0.22.0 では、0.22.0 で作った DB が `{ db_version: 4, current_version: 4, outdated: false }` だった）。

### SPEC-EGOV-SEARCH-FULLTEXT-045 houki-egov-mcp を更新する前に取り込んだ DB を引いたときは、結果を返したうえで入れ直しを案内する

`source: "bulk"` の応答には、常に `ingest` を入れる。

| フィールド | 内容 |
| --- | --- |
| `ingest.db_version` | DB に記録された取り込みの版（整数。SPEC-EGOV-DB-SCHEMA-030）。記録が無いとき、記録が整数として読めないときは `null` |
| `ingest.current_version` | この houki-egov-mcp の取り込みの版（0.22.0 は 4、0.22.1 は 5。SPEC-EGOV-CLI-BULK-DOWNLOAD-039・040） |
| `ingest.outdated` | `db_version` が `null` か、`current_version` より小さいとき `true`。それ以外は `false` |

`ingest.outdated` が `true` のときは、DB を引いた結果（`hits` など）を今までどおり返したうえで、応答に次の 2 つを足す。`search_law` には切り替えない（`source` は `bulk` のまま）。

- `note`: ``このローカル DB (<パス>) は、houki-egov-mcp を更新する前に取り込んだものです。今の houki-egov-mcp なら探せる部分が入っていなかったり、本文が前の形のままだったりすることがあります。`<コマンド>` を 1 回実行すると、取り込み直して解消します（全件の zip 約 290 MB を取得し、10 分ほどかかります）``
- `next_actions`: `[{ action: "bulk_download_everything", reason: "ローカル DB を今の houki-egov-mcp で取り込み直すと、検索に出ない部分が無くなります", example: { command: "<コマンド>" } }]`

`<パス>` は引いた DB のパス（SPEC-EGOV-SEARCH-FULLTEXT-042 の形）、`<コマンド>` は `--bulk-download-everything` を付けた案内のコマンド（SPEC-EGOV-DB-SCHEMA-029）。`note` の文には、取り込みの版の数字を入れない（数字は `ingest` に入れる。`note` は LLM が利用者にそのまま伝えることがあるため、起きていることと、することだけを書く）。

`ingest.outdated` が `false` のとき（`db_version` が `current_version` と同じか、それより大きいとき）は、`note` と `next_actions` のキーを置かない。`db_version` のほうが大きいのは、新しい houki-egov-mcp で作った DB を古い版で引いたときで、利用者がすることは無い。

ヒットが 0 件のときも、1 件以上のときも、同じ文を返す。`freshness.warning`（最後の同期から日がたっていることの警告。SPEC-EGOV-SEARCH-FULLTEXT-023）とは別のもので、両方が付くことがある。`search_law` に切り替えた応答（`source: "api-fallback"`）には `ingest` を置かない（DB を引いていないため）。このツールは、取り込みの版の記録を作らず、書き換えない（SPEC-EGOV-SEARCH-FULLTEXT-039）。

例（ホームディレクトリが `/Users/bonji`、環境変数を付けずに起動）:

- 0.21.2 で作った DB（取り込みの版の記録が無い）で `{ keyword: "民法 不法行為" }` を呼ぶと、`source: "bulk"`、`hits` は今までどおり、`ingest` は `{ db_version: null, current_version: 5, outdated: true }`、`note` は ``このローカル DB (~/.cache/houki-egov-mcp/laws.db) は、houki-egov-mcp を更新する前に取り込んだものです。`` で始まり `npx -y @shuji-bonji/houki-egov-mcp@latest --bulk-download-everything` を含む、`next_actions[0].action` は `bulk_download_everything`、`next_actions[0].example.command` は `npx -y @shuji-bonji/houki-egov-mcp@latest --bulk-download-everything`
- 同じ DB で `{ keyword: "営業用バスの標準軽油使用量" }`（附則別表の中の語）を呼ぶと、`count: 0` で、`ingest`・`note`・`next_actions` は上と同じ
- 0.22.0 の `--bulk-download-everything` で作った DB（記録が `4`）を 0.22.1 で引くと、`ingest` は `{ db_version: 4, current_version: 5, outdated: true }` で、`note` と `next_actions` は上と同じ
- 0.22.1 の `--bulk-download-everything` で入れ直した DB では、`ingest` は `{ db_version: 5, current_version: 5, outdated: false }` で、`note` と `next_actions` のキーは無い
- 記録が `6` の DB（取り込みの版が 6 の houki-egov-mcp で作った DB）を 0.22.1 で引くと、`ingest` は `{ db_version: 6, current_version: 5, outdated: false }` で、`note` と `next_actions` のキーは無い

v0.21.2 までは、取り込みのしかたが変わる前に作った DB を引いても、応答に何も出なかった。0.21.0 以前に作った DB を 0.21.1・0.21.2 で引くと、`{ keyword: "民法 心裡留保" }` が当たらない理由を応答から知ることができなかった（#124・#133）。
