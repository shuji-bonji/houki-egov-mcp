# 差分: get_law（20261214-read-preamble-suppl-appendix）

`specs/current/get_law/spec.md` に対する差分です。見出しの単位で置き換えます。

- `ADDED` の `### SPEC-…` は、current の「できること」の末尾に足す
- 冒頭の「関連する Issue」に `houki-egov-mcp #132（0.22.0）` を足す
- 「入力」の表の `article` の行の内容の末尾に、`` `"前文"` を渡すと前文を返す（SPEC-EGOV-GET-LAW-044） `` を足す
- 「入力」の表の末尾に、次の行を足す
  - `` | `appendix` | 任意 | 附則の別表・様式・付録の番号。1 以上の整数。`suppl_index` と一緒に渡す（SPEC-EGOV-GET-LAW-045）。`get_toc` の `suppl_provisions[].appendices[].index` と同じ番号 | ``
- 「できないこと」の末尾に、次の 2 行を足す
  - `本則の別表・別記・別図・様式・書式・付録を返すこと（appendix は suppl_index と一緒のときだけ受け付ける。SPEC-EGOV-GET-LAW-045）`
  - `前文の段落を 1 つだけ返すこと（前文は全体を返す。SPEC-EGOV-GET-LAW-044）`

## ADDED

### SPEC-EGOV-GET-LAW-044 `article: "前文"` で前文を返す

`article` が、前後の空白を除いて `前文` のときは、条番号として読まず（SPEC-EGOV-GET-LAW-004・005 を使わず）、その法令の前文（e-Gov の `Preamble`）を返す。`search_fulltext` のヒットの `article_num: "前文"`（SPEC-EGOV-SEARCH-FULLTEXT-004）を、そのまま渡せる。

- markdown の 1 行目は `# <法令名> 前文`。本文は、前文の段落を、段落ごとに空行で区切って並べる。2 つ目以降の段落にも項番号の行（SPEC-EGOV-GET-LAW-015）は付けない。末尾の出典の行は SPEC-EGOV-GET-LAW-021 と同じ
- json の `data` は、`article_num: "Preamble"`、`node` が前文のノード（`tag: "Preamble"`）、`paragraph_num: null`、`item_num: null`、`suppl_index: null`、`appendix: null`
- `at` を渡すと、その時点の前文を返す（SPEC-EGOV-GET-LAW-034）
- `paragraph`・`item`・`suppl_index`・`appendix` のどれかを一緒に渡すと、法令を取らずに `INVALID_ARGUMENT`（`error: "前文には paragraph・item・suppl_index・appendix を付けられません"`）
- 前文の無い法令では `ARTICLE_NOT_FOUND`（`error: "条文が見つかりません: 前文"`、`hint: "この法令に前文はありません"`、`next_actions` に `{ action: "get_toc", example: { law_name } }`）
- `前文` 以外の書き方（`"前　文"`、`"Preamble"` など）は、今までどおり条番号として読む（読めなければ `INVALID_ARTICLE_NUM`）

例（XML は 2026-12-14 JST に e-Gov 法令 API で確かめた。応答は見込み）: `{ law_name: "日本国憲法", article: "前文" }` の `markdown` は `# 日本国憲法 前文` で始まり、`日本国民は、正当に選挙された国会における代表者を通じて行動し、…` で始まる段落から、空行で区切った 4 つの段落が続き、`**第2項**` の行は無い。`{ law_name: "日本国憲法", article: "前文", format: "json" }` の `data.article_num` は `"Preamble"`、`data.node.tag` は `"Preamble"`。`{ law_name: "民法", article: "前文" }` は `ARTICLE_NOT_FOUND` で、`hint` は `この法令に前文はありません`。`{ law_name: "日本国憲法", article: "前文", paragraph: 2 }` は `INVALID_ARGUMENT`（v0.21.2 では、`{ law_name: "日本国憲法", article: "前文" }` は `INVALID_ARTICLE_NUM` だった。2026-12-14 21:59 JST に houki-egov-dev で確かめた。#132）。

### SPEC-EGOV-GET-LAW-045 `suppl_index` と `appendix` で、附則の別表・様式・付録を 1 つ返す

tools/list の inputSchema の `appendix` は `type: "integer"`、`minimum: 1` を持つ（SPEC-EGOV-COMMON-ERRORS-023。0・負の数・小数は `INVALID_ARGUMENT`）。`suppl_index` と `appendix` を渡すと、その番号の附則の中の、その番号の別表・様式・付録を 1 つ返す。番号は `get_toc` の `suppl_provisions[].appendices[].index`（SPEC-EGOV-GET-TOC-032）と同じで、`search_fulltext` の `article_num: "附則(<n>) 別表(<m>)"` の `<n>` を `suppl_index` に、`<m>` を `appendix` に渡す。

- markdown の 1 行目は `# <法令名> 附則(<n>) 別表(<m>)`。2 行目に `附則(<n>) <改正法の法令番号、または 制定時><抄なら（抄）>`（SPEC-EGOV-GET-LAW-043 と同じ文）、3 行目に `<題><関係する条の表記>`（例: `附則別表（附則第二条関係）`）を置き、その後に本文を置く。様式と付録も、1 行目は `別表(<m>)` と書く（種類は 3 行目の題で分かる）
- 本文の表は Markdown の表にする（SPEC-EGOV-GET-LAW-016 と同じ書き方）。表でない字は、要素ごとに 1 行にする。図は字にしない。本文に字が 1 つも無いとき（図だけの様式）は、本文の代わりに `（この様式は図だけです。図は list_attachments で探せます）` の 1 行を置く
- json の `data` は、`article_num: null`、`node` がその要素のノード（`tag` は `SupplProvisionAppdxTable` / `SupplProvisionAppdxStyle` / `SupplProvisionAppdx`）、`suppl_index: <n>`、`appendix: <m>`、`paragraph_num: null`、`item_num: null`。`appendix` を渡さないときの `data.appendix` は `null`（キーは常に置く）
- `appendix` を渡して `suppl_index` を渡さないときは、法令を取らずに `INVALID_ARGUMENT`（`error: "appendix を渡すときは suppl_index も渡してください"`、`hint: "appendix で取れるのは附則の別表・様式・付録です。本則の別表はこのツールでは取れません"`）
- `appendix` と一緒に `article`・`paragraph`・`item` のどれかを渡すと、法令を取らずに `INVALID_ARGUMENT`（`error: "appendix を渡すときは article・paragraph・item を渡せません"`）
- その番号の附則が無いときは `RANGE_NOT_FOUND`（SPEC-EGOV-GET-LAW-043 と同じ）
- その附則にその番号の別表・様式・付録が無いときは `ARTICLE_NOT_FOUND`（`error: "条文が見つかりません: 附則(<n>) 別表(<m>)"`）。`hint` は、その附則に別表類が 1 件以上あれば `附則(<n>) の別表・様式・付録は <件数> 件です（appendix は 1〜<件数>）`、無ければ `附則(<n>) に別表・様式・付録はありません`。`next_actions` に `{ action: "get_law_range", example: { law_name, suppl_index: <n> } }` を入れる
- `format` が `toc` のときは、`appendix` を使わない（SPEC-EGOV-GET-LAW-033）
- `suppl_index` だけを渡したときの `INVALID_ARGUMENT`（SPEC-EGOV-GET-LAW-043）は、`appendix` も渡さないときのもので、変わらない

例（XML は 2026-12-14 JST に e-Gov 法令 API で確かめた。応答は見込み）: `{ law_name: "運輸事業の振興の助成に関する法律施行規則", suppl_index: 1, appendix: 1 }` の `markdown` は、1 行目が `# 運輸事業の振興の助成に関する法律施行規則 附則(1) 別表(1)`、2 行目が `附則(1) 制定時`、3 行目が `附則別表（附則第二条関係）` で、その後の表に `| 営業用バスの標準軽油使用量 | １３，３２０リットル |` の行がある。同じ引数に `format: "json"` を足すと、`data.node.tag` は `"SupplProvisionAppdxTable"`、`data.suppl_index` は `1`、`data.appendix` は `1`。`{ …, suppl_index: 1, appendix: 2 }` は `ARTICLE_NOT_FOUND` で、`hint` は `附則(1) の別表・様式・付録は 1 件です（appendix は 1〜1）`。`{ …, suppl_index: 2, appendix: 1 }` は `ARTICLE_NOT_FOUND` で、`hint` は `附則(2) に別表・様式・付録はありません`。`{ …, appendix: 1 }` は `INVALID_ARGUMENT`（v0.21.2 では `appendix` は inputSchema に無く、附則の別表を返すツールが無かった。#132）。

### SPEC-EGOV-GET-LAW-046 目次を返すとき、前文がある法令は最初に `- 前文` の行を置く

目次を返すとき（SPEC-EGOV-GET-LAW-017）、法令に前文があれば、目次の最初に `- 前文` の 1 行を置く。置く位置は `get_toc`（SPEC-EGOV-GET-TOC-031）と同じで、`## 本則` の節があるときはその見出しの前、無いときは本則の箇条書きの前。前文が無い法令では、この行を置かない。

例: `{ law_name: "日本国憲法" }`（目次）の `markdown` は、`# 日本国憲法 — 目次` の次の箇条書きが `- 前文` で始まる。`{ law_name: "民法" }` の目次に `- 前文` の行は無い（v0.21.2 までは、日本国憲法の目次は第一章から始まっていた。#132）。
