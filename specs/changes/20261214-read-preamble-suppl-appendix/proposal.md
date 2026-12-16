---
approved: 2026-12-16
pr: 137
implementation: required
targets: [get_toc, get_law, get_law_range, common_errors]
---

# 変更: 前文と、附則の別表・様式・付録を、get_toc・get_law・get_law_range で読めるようにする（egov #132）

- 対象: `specs/current/get_toc/spec.md`、`specs/current/get_law/spec.md`、`specs/current/get_law_range/spec.md`、`specs/current/common_errors/spec.md`（ID の無い表の 1 行）
- 実装の変更の補足: 下の「実装の変更」
- 状態: 草案（「人が判断すること」は 2026-12-16 JST に決定を反映済み。承認待ち）
- 起こした日: 2026-12-14（JST）
- 起こした役: Spec Steward
- 対象 Issue: houki-egov-mcp #132（前文と附則の別表が全文検索の DB に入っておらず、`search_fulltext` で当たらない）の、条文を取るツールの部分
- 前提: main（`d31ed1f`、v0.21.2）から切り、2026-12-16 JST に main（`508d6be`。#135 の `chore/sync-version` が入った後）の上へ載せ直した。`specs/changes/` にほかの差分は無い
- 対になる差分: `20261214-ingest-preamble-appendix`（#132 の取り込みと検索、#133）。同じ版で出す。附則の別表の番号の数え方は、そちらの SPEC-EGOV-CLI-BULK-DOWNLOAD-037 と同じにする
- 版: 0.22.0（minor）。DB には関わらない（この差分の 3 つのツールは e-Gov 法令 API から条文を取る）

## なぜ変えるか

前文と、附則の別表・様式・付録は、e-Gov 法令 API の応答には入っているが、条文を取るどのツールでも読めない。対になる差分でこれらを全文検索の DB に取り込むと、`search_fulltext` は `前文` や `附則(1) 別表(1)` のヒットを返すようになるが、その本文を取る手段が無いままになる。

附則の別表には、そこにしか無い数値がある。運輸事業の振興の助成に関する法律施行規則の附則第 2 条は「附則別表に掲げる」と書き、排水基準を定める省令の附則（昭和五一年総理府令第三七号）第 2 項は、暫定の排水基準を「附則別表」の下欄で定めている。`get_law_range` で附則を取っても、この表は返らない。

## 今の動き（v0.21.2）

- `get_toc`: `toc` は本則の編・章・節と条、`suppl_provisions` は附則と附則の中の条だけ。前文も、附則の別表も出ない
- `get_law`: `article` は条番号だけを受け付ける。前文と附則の別表を指す引数が無い
- `get_law_range` の `suppl_index`: 附則の中の条（条の無い附則は項）だけを返す。附則の別表は返さない
- e-Gov 法令 API の木には、`LawBody` のすぐ下に `Preamble`、`SupplProvision` のすぐ下に `SupplProvisionAppdxTable` などが入っている（下の「確かめた値」）

## 変えた後の動き

shuji の決定（2026-12-14 JST）: 前文と附則の別表を、取得のツールでも同じ版で読めるようにする。指し方は Steward の案（下の「人が判断すること」）。

1. **`get_toc` は、前文があることを `preamble` と目次の 1 行で返す（GET-TOC-031）**
2. **`get_toc` は、附則ごとに別表・様式・付録の一覧を `appendices` で返す（GET-TOC-032）**
3. **`get_law` は、`article: "前文"` で前文を返す（GET-LAW-044）。** `search_fulltext` の `article_num: "前文"` を、そのまま `article` に渡せる
4. **`get_law` は、`suppl_index` と `appendix` で、附則の別表・様式・付録を 1 つ返す（GET-LAW-045）。** `search_fulltext` の `附則(<n>) 別表(<m>)` の `<n>` と `<m>` を渡す
5. **`get_law` の目次にも前文の行を出す（GET-LAW-046）**
6. **`get_law_range` の `suppl_index` の範囲は、条の後に附則の別表・様式・付録を入れる（GET-LAW-RANGE-036）**
7. **別表類は文字数の上限に収まる分だけ入れ、入らなかったものは `get_law` での取り方を返す（GET-LAW-RANGE-037）**

```mermaid
flowchart LR
  S["search_fulltext のヒット"] -->|"article_num: 前文"| A["get_law { article: 前文 }"]
  S -->|"附則(n) 別表(m)"| B["get_law { suppl_index: n, appendix: m }"]
  T["get_toc の suppl_provisions[].appendices"] --> B
  T --> C["get_law_range { suppl_index: n }"]
  C -->|"上限に入らなかった別表"| B
```

## 変わる仕様 ID

| 種類 | 仕様 ID |
| --- | --- |
| ADDED | SPEC-EGOV-GET-TOC-031・032、SPEC-EGOV-GET-LAW-044・045・046、SPEC-EGOV-GET-LAW-RANGE-036・037 |
| MODIFIED | なし |
| REMOVED | なし |

ADDED 7、MODIFIED 0、REMOVED 0。新しい番号は、その機能の `specs/` と `src/` にある最大の番号の次にした（2026-12-14 JST に `grep` で確かめた。`npx spec-ids next` は実行していない）。今ある仕様の文は置き換えず、入力の表・「できないこと」・`common_errors` の code の表（どれも ID の無い節）に行を足す。

## 変わらない振る舞い

- `get_toc` の `toc`・`node_count`・`depth`・`truncated`。前文は `toc` に入れず、ノードの数にも数えない
- `get_toc` の `suppl_provisions[]` の今あるフィールド（`article_count`・`paragraph_only`・`children` など）と、`suppl.count`・`suppl.article_count`
- `get_law` の、条番号を渡したときの応答。`article` が `前文` でないときの読み方（SPEC-EGOV-GET-LAW-004・005）
- `get_law` に `suppl_index` だけを渡したときの `INVALID_ARGUMENT`（SPEC-EGOV-GET-LAW-043）
- `get_law_range` の本則の範囲（`path`・編章節の番号）の応答。`range.appendices` が空の配列で増えるだけ
- `get_law_range` の `range.article_count`・`returned_count`・`truncated`・`next_from_article` の意味（条だけを数え、条の打ち切りだけを表す）
- 字の扱い（SPEC-EGOV-COMMON-LAW-TEXT-001）。前文と別表の字にも同じ規則を使う

## 互換性（0.22.0 の CHANGELOG に書くもの）

| 場面 | 0.21.2 | 0.22.0 |
| --- | --- | --- |
| `get_toc { law_name: "日本国憲法" }` | 前文は出ない | `preamble: { paragraph_count: 4 }`、`markdown` の目次の最初に `- 前文` |
| `get_toc`（前文の無い法令） | `preamble` のキーが無い | `preamble: null` |
| `get_toc` の `suppl_provisions[]` | `appendices` のキーが無い | `appendices`（配列。無ければ空）。`markdown` の附則の行に `・別表など <件数> 件` |
| `get_law { law_name: "日本国憲法", article: "前文" }` | `INVALID_ARTICLE_NUM` | 前文を返す |
| `get_law { …, suppl_index: 1, appendix: 1 }` | `INVALID_ARGUMENT`（`appendix` は inputSchema に無い） | 附則(1) の別表(1) を返す |
| `get_law` の `format: "json"` の `data` | `appendix` のキーが無い | `appendix`（渡さないときは `null`）が常にある |
| `get_law_range { …, suppl_index: <n> }`（別表のある附則） | 条（または項）だけ | 条（または項）の後に別表類。`range.appendices` に一覧 |
| `get_law_range` の `range` | `appendices` のキーが無い | `appendices`（配列。本則の範囲と、別表類の無い附則では空） |

`get_law_range` の `suppl_index` の応答は、別表のある附則で長くなる。`max_chars` の中に収まる分しか入れないので、応答が今の上限を超えることは無い。

## 実装 PR で直す文書

| # | 場所 | 直すこと |
| --- | --- | --- |
| 1 | CHANGELOG 0.22.0 | `Added` に #132 の取得の部分。上の「互換性」の表 |
| 2 | `src/tools/definitions.ts` | `get_law` の `article` の description に `"前文"`、`appendix` の引数（`type: "integer"`、`minimum: 1`）。`get_law`・`get_law_range`・`get_toc` の description に、前文と附則の別表を読めること |
| 3 | README の `get_law`・`get_law_range`・`get_toc` の段落 | 前文と附則の別表の取り方 |
| 4 | houki-research-skill | `search_fulltext` のヒットから本文を取る手順に、`前文` と `附則(<n>) 別表(<m>)` の取り方を足す。`scripts/mcp-refs.config.json` と `mcp-snapshots/` を 0.22.0 に上げる。houki-research-skill のブランチで行う |
| 5 | houki-hub `scripts/reference-examples/houki-egov/ja/` | `get_law`・`get_law_range`・`get_toc` の呼び出し例を実測で足す |

## 実装の変更

- `src/services/law-tree.ts`: 前文のノードを取る関数、附則の別表類を番号順に取る関数（別表 → 様式 → 付録の順に並べ替える。木は文書の並びで届くので、取り込みの番号と合わせるには並べ替えが要る）
- `src/services/law-service.ts`: `getLawToc()` に `preamble` と `appendices`、`getLawArticle()` に前文と `appendix` の分岐、`getLawRange()` に別表類の節と `range.appendices`
- `src/formatters/markdown.ts`: 前文の整形（段落を空行で区切り、項番号の行を付けない）、別表類の整形（表は今の `formatTableStructLines()`）、目次の `- 前文` の行と附則の行の末尾
- 受入テスト: `src/spec-tests/20261214-read-preamble-suppl-appendix/` に、ADDED の 7 件を、ツールの呼び出しで通して書く（e-Gov の応答は差し替える）。既存のテストの期待値は変えない

## 取り込みのとき（Publisher）

- 3 つの spec.md に、差分の spec.md の指示のとおり ADDED を足し、入力の表と「できないこと」を直す
- `specs/current/common_errors/spec.md` の「エラーの code」の表の `ARTICLE_NOT_FOUND` の行を、`法令はあるが、求めた条・項・号（前文、附則の別表・様式・付録を含む）が無い` にする（ID の無い節の変更）
- この差分のフォルダーを `specs/releases/v0.22.0/20261214-read-preamble-suppl-appendix/` へ移し（`git mv`）、この proposal.md の「状態」を取り込み済みにする
- `Closes #132` は、この差分と対になる差分の両方が入った実装 PR の本文に書く

## 人が判断すること

2026-12-16 JST に、shuji が 1〜9 を勧める案のとおりに決めた。残りは承認日だけ。

1. **前文は `article: "前文"` で指す。** `search_fulltext` が `article_num: "前文"` を返すので、ヒットの値をそのまま渡せる。引数は増えない。別の案は `preamble: true` の引数を足す形で、`article` の意味（条番号）は変わらないが、LLM はヒットの値から引数を組み立て直すことになる。**決定: `article: "前文"`**（shuji の決定、2026-12-16 JST）
2. **附則の別表は `appendix`（整数）で指す。** `article: "別表1"` のように文字列で受ける形は、題（`附則別表第一`、`附則第二号様式`）と番号の取り違えが起きやすいので採らなかった。**決定: `appendix`**（shuji の決定、2026-12-16 JST）
3. **`appendix` は `suppl_index` と一緒のときだけ受け付ける。** 本則の別表は、この差分では返さない（今も返すツールが無い。最大で 452,151 字あり、文字数の上限の決め方が要る）。`appendix` だけを渡すと `INVALID_ARGUMENT` にして、その旨を `hint` に書く。本則の別表を取れるようにするときは、この制限を外す差分にできる。**決定: この差分では附則だけ**（shuji の決定、2026-12-16 JST）。本則の別表を返すツールは、別の Issue に起こす（下書きは houki-hub `docs/notes/issues-2026-12-16-egov-main-appendix/`）
4. **`get_law_range` は、別表類を本文ごと入れる。** 一覧だけを返して本文は `get_law` で取る形にもできるが、小さい表（排水基準の附則別表など）を読むのに 2 回の呼び出しが要る。全件の zip では、附則 1 本の別表類の合計は最大 82,481 字で、30,000 字を超える附則は 918 本のうち 81 本（下の「確かめた値」）。**決定: 入れる。入り切らないものは `get_law` を案内する**（shuji の決定、2026-12-16 JST）
5. **条を上限で打ち切ったときは、別表類を入れない。** 別表類は条の後に置くので、条の続き（`from_article`）を最後まで取ったときに入る。**決定: この形**（shuji の決定、2026-12-16 JST）
6. **別表類を入れ切れなかったことは、`range.truncated` に含めない。** `truncated` と `next_from_article` は条の打ち切りの意味のまま残す（今の利用者の読み方を変えないため）。別表類は `range.appendices[].returned` で分かる。**決定: 分ける**（shuji の決定、2026-12-16 JST）
7. **前文が無い・別表が無いときの code は `ARTICLE_NOT_FOUND`。** 新しい code は作らない。`common_errors` の表の説明に前文と附則の別表を足す。**決定: `ARTICLE_NOT_FOUND`**（shuji の決定、2026-12-16 JST）
8. **前文の段落を 1 つだけ取る指定（`paragraph`）は受け付けない。** 前文は最大で 1,656 字（全件の zip）で、全体を返して足りる。**決定: 受け付けない**（shuji の決定、2026-12-16 JST）
9. **様式・書式の図は字にしない。** 附則の様式 432 件のうち 51 件は題のほかに字が無い。本文が空のときは、図が `list_attachments` で探せることを 1 行で書く。**決定: この形**（shuji の決定、2026-12-16 JST）
10. **承認日。** front matter の `approved` と `pr` を、shuji がマージの前に書く

## 確かめた値

| 何を | 結果 | いつ・どうやって | 使った仕様 ID |
| --- | --- | --- | --- |
| e-Gov 法令 API の木の前文 | `321CONSTITUTION` の `law_full_text` の `LawBody` の子は `LawTitle`・`Preamble`・`MainProvision`。`Preamble` の子は `Paragraph`（`Num` が 1〜4）で、その子は `ParagraphNum`（空）と `ParagraphSentence` | 2026-12-14 21:51 JST、`https://laws.e-gov.go.jp/api/2/law_data/321CONSTITUTION?response_format=json` | GET-TOC-031、GET-LAW-044 |
| e-Gov 法令 API の木の附則の別表 | `423M60000808001` の 1 本目の `SupplProvision` の子は `SupplProvisionLabel`・`Article`・`Article`・`SupplProvisionAppdxTable`。別表の子は `SupplProvisionAppdxTableTitle`・`RelatedArticleNum`・`TableStruct` | 同上（`423M60000808001`） | GET-TOC-032、GET-LAW-045、GET-LAW-RANGE-036 |
| `get_law_range` の `suppl_index` に別表が入らない | `{ law_name: "運輸事業の振興の助成に関する法律施行規則", suppl_index: 1 }` は第1条・第2条だけ（`article_count: 2`、`body_chars: 123`）。`{ law_name: "排水基準を定める省令", suppl_index: 6 }` は項 4 件だけ（`body_chars: 368`） | 2026-12-14 18:04 JST、houki-egov-dev 0.21.2 | GET-LAW-RANGE-036 |
| `get_toc` に附則の別表が出ない | `{ law_name: "運輸事業の振興の助成に関する法律施行規則", suppl: "full" }` の `suppl_provisions[0].children` は条 2 件だけ。`markdown` は `- 附則(1) 制定時 — 条 2 件` | 同上 | GET-TOC-032 |
| `get_toc` に前文が出ない | `{ law_name: "日本国憲法", depth: 1 }` の `toc` は第一章〜第十一章の 11 件 | 2026-12-14 17:29 JST、houki-egov-dev 0.21.2（#132 の本文） | GET-TOC-031 |
| 附則 1 本の別表類の大きさ（全件の zip、字数は空白を除き題を含む） | 別表類を持つ附則は 918 本。合計が 30,000 字を超える附則は 81 本、120,000 字を超える附則は 0 本、最大は 82,481 字。1 つで 30,000 字を超える附則の別表は 2,020 のうち 14 | 2026-12-14 21:55 JST、全件の zip を数えた | GET-LAW-RANGE-037 |
| 別表・様式・付録が混ざる附則 | 918 本のうち 5 本。海洋汚染等及び海上災害の防止に関する法律施行規則（`346M50000800038`）の 84 本目の附則は、附則別表第一〜第四と、様式 5 つ | 同上 | GET-TOC-032、GET-LAW-045 |
| 前文の大きさ | 67 本の XML（54 法令）、合わせて 33,147 字、最大 1,656 字 | 2026-12-14 18:00 JST 頃、全件の zip | GET-LAW-044 |
| 今の表の整形 | 見出し行の無い表は `\|  \|  \|` の空の見出し行と `\| --- \| --- \|` の後に、1 行目からデータを出す（SPEC-EGOV-GET-LAW-016） | main `d31ed1f` の `src/formatters/markdown.ts` を読んだ | GET-LAW-045、GET-LAW-RANGE-036 |

## 確かめていない点

- `at` を渡したときの e-Gov 法令 API の木に、前文と附則の別表が同じ形で入っているか（`at` なしの応答だけを見た）
- 例の `markdown`。どれも XML と今の整形の規則から組み立てた見込みで、実装して出した値ではない
- 付録（`SupplProvisionAppdx`。全件で 2 件）の数式と一覧が、今の整形でどう出るか
- `npx spec-ids next` で取った番号。実装の前に `npx spec-ids check` を通す

## この差分の外で見つけたこと

- **本則の別表の本文を返すツールが無い。** `search_fulltext` は `article_num: "別表(1)"` のヒットを返すが、`get_toc`・`get_law`・`get_law_range` のどれでも読めない（`get_toc { law_name: "排水基準を定める省令", suppl: "none" }` の `toc` は第1条・第2条の 2 件。2026-12-14 21:53 JST、houki-egov-dev 0.21.2）。この差分の「人が判断すること」3 のとおり、ここでは扱わず、別の Issue に起こす（shuji の決定、2026-12-16 JST）。下書きは houki-hub `docs/notes/issues-2026-12-16-egov-main-appendix/`
