# 差分: get_toc（20261214-read-preamble-suppl-appendix）

`specs/current/get_toc/spec.md` に対する差分です。見出しの単位で置き換えます。

- `ADDED` の `### SPEC-…` は、current の「できること」の末尾に足す
- 冒頭の「関連する Issue」に `houki-egov-mcp #132（0.22.0）` を足す
- 「できないこと」の末尾に、次の 2 行を足す
  - `前文と、附則の別表・様式・付録の本文を返すこと（前文は get_law の article: "前文"、附則の別表は get_law_range の suppl_index か、get_law の suppl_index と appendix）`
  - `本則の別表・別記・別図・様式・書式・付録を目次に出すこと`

## ADDED

### SPEC-EGOV-GET-TOC-031 前文がある法令は、`preamble` と目次の 1 行でそのことを返す

応答に `preamble` を常に置く。法令に前文（e-Gov の `Preamble`）があるときは `{ paragraph_count: <前文の段落の数> }`、無いときは `null`。

`markdown` は、前文があるとき、目次の最初に `- 前文` の 1 行を置く。附則を 1 本以上返すとき（`## 本則` の節があるとき。SPEC-EGOV-GET-TOC-011）は `## 本則` の見出しの前に、それ以外のときは本則の箇条書きの前に置く。前文が無いときは、この行を置かない。

前文は `toc` に入れず、`node_count`（SPEC-EGOV-GET-TOC-016）にも数えない。`depth` を渡しても、`preamble` と `- 前文` の行は変わらない。前文の本文は `get_law` の `article: "前文"` で取る（SPEC-EGOV-GET-LAW-044）。

例: `{ law_name: "日本国憲法" }` は `preamble: { paragraph_count: 4 }` を返し、`markdown` は `# 日本国憲法 — 目次` の次の箇条書きが `- 前文` で始まる。`{ law_name: "民法" }` は `preamble: null` で、`markdown` に `- 前文` の行は無い（v0.21.2 までは `preamble` のキーが無く、日本国憲法の目次は第一章から始まっていた。#132）。

### SPEC-EGOV-GET-TOC-032 附則ごとに、別表・様式・付録の一覧を `appendices` で返す

`suppl_provisions` の各要素に、その附則が持つ別表（`SupplProvisionAppdxTable`）・様式（`SupplProvisionAppdxStyle`）・付録（`SupplProvisionAppdx`）の一覧を `appendices` で入れる。`appendices` は常に配列で、1 つも無い附則では空の配列。`suppl` が `list` でも `full` でも入れる。

| フィールド | 内容 |
| --- | --- |
| `index` | 附則の中での番号（1 始まり）。その附則の別表を出現順に数え、続けて様式を出現順に、続けて付録を出現順に数える。`search_fulltext` が `附則(<n>) 別表(<m>)` と表示する `<m>`（SPEC-EGOV-CLI-BULK-DOWNLOAD-037）と同じで、`get_law` の `appendix` に渡せる |
| `tag` | `SupplProvisionAppdxTable` / `SupplProvisionAppdxStyle` / `SupplProvisionAppdx` |
| `title` | 題（例: `附則別表`、`附則第一号様式`、`附則付録第一`）。題が無ければ `null` |
| `related_article` | 関係する条の表記（例: `（附則第二条関係）`）。無ければ `null` |

`markdown` の附則の行（SPEC-EGOV-GET-TOC-011）は、`appendices` が 1 件以上のとき、`— 条 <N> 件`（または `— 項のみ`）の後ろに `・別表など <件数> 件` を付ける。改正法の題名（` ／ 改正法: …`）はその後ろ。`suppl: "full"` のときは、附則の中の条の行の後に、1 段下げて `- 別表(<index>) <題><関係する条の表記>` の行を、番号順に書く。

`article_count`・`paragraph_only`・`children`、応答の `suppl.count`・`suppl.article_count` は、今までどおり条だけを数える。

例（XML は 2026-12-14 JST に e-Gov 法令 API で確かめた。応答は見込み）: `{ law_name: "運輸事業の振興の助成に関する法律施行規則" }` の `suppl_provisions[0].appendices` は `[{ index: 1, tag: "SupplProvisionAppdxTable", title: "附則別表", related_article: "（附則第二条関係）" }]`、`suppl_provisions[1].appendices` は `[]`。`markdown` の附則の 1 行目は `- 附則(1) 制定時 — 条 2 件・別表など 1 件`。`suppl: "full"` では、その下の `  - 第2条 （経過措置）` の次に `  - 別表(1) 附則別表（附則第二条関係）` を書く。海洋汚染等及び海上災害の防止に関する法律施行規則の 84 本目の附則では、附則別表第一〜第四が `index` 1〜4、様式 5 つが `index` 5〜9（v0.21.2 までは `appendices` のキーが無く、附則の別表は目次に出なかった。#132）。
