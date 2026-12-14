# 差分: get_law_range（20261214-read-preamble-suppl-appendix）

`specs/current/get_law_range/spec.md` に対する差分です。見出しの単位で置き換えます。

- `ADDED` の `### SPEC-…` は、current の「できること」の末尾に足す
- 冒頭の「関連する Issue」に `houki-egov-mcp #132（0.22.0）` を足す
- 「入力」の表の `suppl_index` の行の内容の末尾に、`附則の別表・様式・付録も条の後に返す（SPEC-EGOV-GET-LAW-RANGE-036）` を足す
- 「できないこと」の末尾に、次の 3 行を足す
  - `本則の範囲に、別表・別記・別図・様式・書式・付録を入れること（入れるのは suppl_index の範囲の、附則の別表・様式・付録だけ。SPEC-EGOV-GET-LAW-RANGE-036）`
  - `附則の別表・様式・付録を途中で打ち切ること、条より先に返すこと（SPEC-EGOV-GET-LAW-RANGE-037）`
  - `前文を返すこと（get_law の article: "前文"）`

## ADDED

### SPEC-EGOV-GET-LAW-RANGE-036 `suppl_index` の範囲は、条の後に附則の別表・様式・付録を入れる

`suppl_index` で附則 1 本を範囲にしたとき（SPEC-EGOV-GET-LAW-RANGE-012）、その附則が持つ別表（`SupplProvisionAppdxTable`）・様式（`SupplProvisionAppdxStyle`）・付録（`SupplProvisionAppdx`）を、条の節の後に、番号順に入れる。条を持たず項だけの附則（SPEC-EGOV-GET-LAW-RANGE-013）では、項の本文の後に入れる。番号は `get_toc` の `suppl_provisions[].appendices[].index`（SPEC-EGOV-GET-TOC-032）と同じ。

- `markdown` の節は、見出しが `## 別表(<m>) <題><関係する条の表記>`（例: `## 別表(1) 附則別表（附則第二条関係）`）で、本文の書き方は `get_law` の `appendix`（SPEC-EGOV-GET-LAW-045）と同じ（表は Markdown の表、図は字にしない、字が無ければ `（この様式は図だけです。図は list_attachments で探せます）`）
- 応答の `range.appendices` に、その附則の別表類の一覧を番号順に入れる。要素は `index`・`tag`・`title`・`related_article`（SPEC-EGOV-GET-TOC-032 と同じ）と、本文を `markdown` に入れたかどうかの `returned`（`true` / `false`）
- `range.appendices` は常に配列にする。別表類の無い附則と、本則の範囲（`path`、編・章・節の番号）では空の配列。本則の範囲には、別表類の節を入れない
- `range.body_chars` は、条の節と別表類の節を合わせた文字数にする。`range.article_count`・`range.returned_count`・`articles` は、今までどおり条だけを数える
- `range.appendices` が 1 件以上のとき、`range.note`（と `markdown` の末尾の同じ行。SPEC-EGOV-GET-LAW-RANGE-026）の、本文の文字数の文の前に、`附則の別表など <件数> 件のうち <返した数> 件を返しました` の文を足す

例（XML は 2026-12-14 JST に e-Gov 法令 API で確かめた。応答は見込み）: `{ law_name: "運輸事業の振興の助成に関する法律施行規則", suppl_index: 1 }` の `markdown` は、`## 第1条`・`## 第2条` の節の後に `## 別表(1) 附則別表（附則第二条関係）` の節を持ち、その表に `| 営業用バスの標準軽油使用量 | １３，３２０リットル |` の行がある。`range.appendices` は `[{ index: 1, tag: "SupplProvisionAppdxTable", title: "附則別表", related_article: "（附則第二条関係）", returned: true }]`、`range.article_count` は 2 のまま、`range.note` に `附則の別表など 1 件のうち 1 件を返しました` を含む。`{ law_name: "排水基準を定める省令", suppl_index: 6 }`（項だけの附則）は、項 4 件の本文の後に `## 別表(1) 附則別表` の節を持つ。`{ law_name: "民法", path: "Part1/Chapter1" }` の `range.appendices` は `[]`（v0.21.2 では、どちらの附則も別表を返さず、`range.appendices` のキーは無かった。2026-12-14 18:04 JST に houki-egov-dev で確かめた。#132）。

### SPEC-EGOV-GET-LAW-RANGE-037 附則の別表・様式・付録は文字数の上限に収まる分だけ入れ、入らなかったものは `get_law` での取り方を返す

SPEC-EGOV-GET-LAW-RANGE-036 の別表類の節は、条の節と合わせた文字数が `max_chars` を超えない範囲で入れる。

- 条を文字数の上限で打ち切ったとき（`range.truncated` が `true`。SPEC-EGOV-GET-LAW-RANGE-008）は、別表類を 1 件も入れない。別表類は条の後に置くので、`from_article` で続きを取り、範囲の最後の条まで返した呼び出しで入る
- 条を最後まで返したときは、別表類を番号順に入れ、節を足すと `max_chars` を超えるものの手前で止める。別表類の途中では切らず、止めた後の別表類は、小さくても入れない
- 条も項の本文も無く、返す本文が 1 文字も無い附則では、1 件目の別表類だけは `max_chars` を超えても入れる（空の応答を返さないため。SPEC-EGOV-GET-LAW-RANGE-010 と同じ考え方）
- 入れなかった別表類は、`range.appendices[].returned` を `false` にする
- 入れなかった別表類が 1 件以上あるときは、`range.note` の別表類の文の後に `入り切らなかった別表は、get_law に suppl_index と appendix を付けて 1 つずつ取れます` を足し、`range.next_actions` に、入れなかった別表類ごと（番号順に先頭の 5 件まで）の `{ action: "get_law", reason: "附則(<n>) の別表(<m>)（<題>）を取れます", example: { law_name, suppl_index: <n>, appendix: <m> } }` を入れる。`at` を渡していれば `example` に同じ `at` を入れる。条の続きの案内（SPEC-EGOV-GET-LAW-RANGE-008）があるときは、その後ろに並べる
- `range.truncated` と `range.next_from_article` は、今までどおり条の打ち切りだけを表す。別表類を入れ切れなかっただけでは `range.truncated` は `false` のまま

例（説明のために作った附則。条 2 件で本文 600 文字、別表(1) の節が 900 文字、別表(2) の節が 2,500 文字、別表(3) の節が 300 文字）: `max_chars: 2000` で取ると、条 2 件と別表(1) を返し、`range.truncated` は `false`、`range.appendices` の `returned` は `[true, false, false]`、`range.note` に `附則の別表など 3 件のうち 1 件を返しました` と `入り切らなかった別表は、get_law に suppl_index と appendix を付けて 1 つずつ取れます` を含み、`range.next_actions` は `[{ action: "get_law", example: { law_name, suppl_index: 1, appendix: 2 } }, { action: "get_law", example: { law_name, suppl_index: 1, appendix: 3 } }]`（`reason` 付き）。同じ附則の条が上限で打ち切られたとき（`range.truncated: true`）は、`returned` は 3 件とも `false` で、`range.next_actions` の 1 件目は `from_article` を付けた `get_law_range`。

e-Gov の全件の zip（2026-12-14 JST）では、別表類を持つ附則は 918 本で、別表類の合計が 30,000 字（`max_chars` の既定）を超える附則は 81 本、120,000 字（`max_chars` の上限）を超える附則は無く、最大は 82,481 字だった。
