---
approved: 2026-12-17
pr: 141
implementation: required
targets: [cli_bulk_download, search_fulltext]
---

# 変更: 取り込んだ本文の字を、XML に書かれた順に並べる（egov #134）

- 対象: `specs/current/cli_bulk_download/spec.md`、`specs/current/search_fulltext/spec.md`（例の数字だけ）
- 実装の変更の補足: 下の「実装の変更」
- 状態: 草案（「人が判断すること」は 2026-12-17 JST に決定を反映済み。承認待ち）
- 起こした日: 2026-12-17（JST）
- 起こした役: Spec Steward
- 対象 Issue: houki-egov-mcp #134（取り込みで、号・表・引用の表が交互に並ぶ箇所の本文の並びが XML と違う）
- 前提: main（`0f37d89`、v0.22.0）から切った。**0.22.0 の 3 つの差分（`20261214-ingest-preamble-appendix`・`20261214-read-preamble-suppl-appendix`・`20261216-db-schema-016-ingest-version`）は、2026-12-17 02:30 JST の時点でまだ `specs/changes/` にあり、`specs/current/` に取り込まれていない（Publisher の作業が残っている）。** この差分が除く「できないこと」の行と、上げる取り込みの版（SPEC-EGOV-CLI-BULK-DOWNLOAD-039）は、その取り込みの後の current にしかない。下の「人が判断すること」1
- 版: 0.22.1（patch）。不具合の修正。DB のスキーマの版（3）は変えない。`INGEST_VERSION` を 4 から 5 に上げる。利用者は `--bulk-download-everything` のやり直しが 1 回要る（0.22.0 の `search_fulltext` と `--status` が案内する）

## なぜ変えるか

一括ダウンロードの取り込みは、同じ親の要素の下の子を、要素の種類ごとにまとめて読んでいる。そのため、号と表が交互に並ぶ別表や、文の途中に引用の表がある改正規定では、DB に入る本文（`body_raw`・`body`）の字の並びが XML と違う（#134）。字の欠けは無く、語の検索の当たり外れは変わらないが、`search_fulltext` の `snippet` に、XML では隣り合っていない字が続けて出ることがある。

0.22.0（#132・#133）の決定で、この件は 0.22.0 では直さず「できないこと」に書いた。0.22.0 で、取り込みが古い DB を引いたときに `search_fulltext` と `--status` が入れ直しを案内するようになったので、取り込みの版を上げても、利用者は応答から入れ直しを知ることができる。

## 今の動き（v0.22.0）

- 取り込みは、XML を要素の名前ごとにまとめた形で読み、まとめたキーの順に字をつなぐ。親のすぐ下の字は、子の要素の字の後ろに置かれる
- 別表のすぐ下が「号 → 表 → 号 → 表」の順のとき、本文は「号、号、表、表」の順になる
- 文の途中に引用（`QuoteStruct`）があるとき、引用の中の字が、文の字より前に移る
- 2026-12-14 JST の全件の zip を 0.21.2 の取り込みで読むと、1,150,917 行のうち 517 行が該当した（#134 の本文）。0.22.0 で足した行（前文・附則の別表・書式・付録）で該当する行の数は数えていない（下の「確かめていない点」）
- `get_law`・`get_law_range` などの取得のツールは e-Gov 法令 API から条文を取るので、この件の影響を受けない

## 変えた後の動き

1. **取り込む行の本文の字を、XML に書かれた順に並べる（CLI-BULK-DOWNLOAD-040）。** 種類の違う要素が交互に並んでも、文の途中に引用があっても、XML の順のまま
2. **並びの違いが無い行の本文は、0.22.0 と 1 字も変わらない。** 改行の位置、除く字、表の欄を区切らないこと、ルビなどの扱い、行の番号の振り方は変えない
3. **取り込みの版を 5 にする。** 0.22.0 までに作った DB を 0.22.1 で引くと、`search_fulltext` が `ingest.outdated: true` と入れ直しの案内を返す（SEARCH-FULLTEXT-045。文は 0.22.0 と同じ）

## 変わる仕様 ID

| 種類 | 仕様 ID |
| --- | --- |
| ADDED | SPEC-EGOV-CLI-BULK-DOWNLOAD-040 |
| MODIFIED | SPEC-EGOV-SEARCH-FULLTEXT-001・045（例と表の中の取り込みの版の数字を 4 から 5 にする。振る舞いは変えない） |
| REMOVED | なし |

ADDED 1、MODIFIED 2、REMOVED 0。番号は、`specs/` と `src/` にある CLI-BULK-DOWNLOAD の最大の番号（039。0.22.0 の差分の中）の次にした（2026-12-17 JST に `grep` で確かめた。`npx spec-ids next` は、0.22.0 の差分が current に取り込まれる前は 036 を返すので使っていない）。

SEARCH-FULLTEXT-001・045 は、例の中に `current_version: 4` を書いていて、受入テスト（`src/spec-tests/20261214-ingest-preamble-appendix/search_fulltext.test.ts`）も同じ数字を直に書いている。取り込みの版を 5 にすると、この例とテストが今の振る舞いと合わなくなるので、例の数字を直す（下の「人が判断すること」5）。CLI-BULK-DOWNLOAD-039 の「0.22.0 は 4」と例は、0.22.1 の後も 0.22.0 についての記述として正しいので、書き換えない。

## 変わらない振る舞い

- DB のスキーマの版（3）と、テーブル・列の形
- 行の数、行の番号（`article_num`）、条の見出し（`caption`）、編章節の見出し（`chapter_path`）。変わるのは本文の字の並びだけ
- 附則の別表・様式・付録の番号（別表 → 様式 → 付録の順の通し番号。SPEC-EGOV-CLI-BULK-DOWNLOAD-037）と、本則の別表類の番号（SPEC-EGOV-CLI-BULK-DOWNLOAD-012・038）。`get_toc` の `suppl_provisions[].appendices[].index` と `get_law` の `appendix` が同じ番号を使っている（SPEC-EGOV-GET-TOC-032）ため
- `search_fulltext` の応答の形と、入れ直しの案内の文（SEARCH-FULLTEXT-045）
- 取得のツール（`get_toc`・`get_law`・`get_law_range` など）

## 互換性（0.22.1 の CHANGELOG に書くもの）

| 場面 | 0.22.0 | 0.22.1 |
| --- | --- | --- |
| 0.22.0 で作った DB を 0.22.1 の `search_fulltext` で引く | `ingest: { db_version: 4, current_version: 4, outdated: false }` | `ingest: { db_version: 4, current_version: 5, outdated: true }` と、入れ直しを案内する `note`・`next_actions` |
| 0.22.1 の `--bulk-download-everything` で入れ直した DB を引く | — | `ingest: { db_version: 5, current_version: 5, outdated: false }`。並びの違っていた行の `snippet` が XML の順になる |
| 0.22.1 で作った DB を 0.22.0 で引く | — | 引ける。`ingest` は `{ db_version: 5, current_version: 4, outdated: false }` で、案内は出ない |
| 語の検索の当たり外れ | — | 変わらない（字は全部入っていたため） |

## 実装 PR で直す文書

| # | 場所 | 直すこと |
| --- | --- | --- |
| 1 | CHANGELOG 0.22.1 | `Fixed` に #134。上の「互換性」の表。入れ直しが要ること（応答が案内すること） |
| 2 | README の「CLI（ローカル DB の構築）」 | 0.22.0 以前に作った DB は 0.22.1 で `--bulk-download-everything` を 1 回実行すること |
| 3 | `src/services/bulk/ingester.ts` の `INGEST_VERSION` の注記 | 5 の行を足す |
| 4 | `src/services/bulk/xml-parser.ts` の冒頭の注記 | 「文の途中の要素」の節に、要素の並びも XML の順に読むことを足す。附則の別表の番号の振り方の注記（「fast-xml-parser がタグごとにまとめるため」）は、理由を「`get_toc` と同じ番号にするため」に直す |
| 5 | houki-research-skill `scripts/mcp-refs.config.json` と `mcp-snapshots/` | 0.22.1 に上げる。houki-research-skill のブランチで行う |

## 実装の変更

- `src/services/bulk/xml-parser.ts`: 本文を作る部分を、文書の並びを保つ解析（fast-xml-parser の `preserveOrder: true`）の木から字を集める形に置き換える。行の切り出し（条・前文・附則・別表類）と、行の番号の振り方は変えない
- `flattenInlineElements()`（ルビなどの囲みを外す前処理。SPEC-EGOV-CLI-BULK-DOWNLOAD-034・035）は残す。並びを保つ解析にしても、字の扱いの規則は同じ
- `src/services/bulk/ingester.ts`: `INGEST_VERSION` を 5 にする。`src/test-helpers/ingest-preamble-appendix-fixture.ts` の `CURRENT_INGEST_VERSION` も 5 にする
- 受入テスト（Test Designer）: `src/spec-tests/20261217-ingest-document-order/` に、040 を書く。説明用の XML で、少なくとも (1) 別表のすぐ下の号と表の交互、(2) 項の中の号と表の交互、(3) 文の途中の引用、(4) 条の無い附則の段落の中の引用、(5) 並びの違いが無い条（0.22.0 と同じ本文）を確かめる。既存のテストの期待値は、次のものだけを直す
  - SEARCH-FULLTEXT-001・045 の受入テスト（`src/spec-tests/20261214-ingest-preamble-appendix/search_fulltext.test.ts` の 166・176・269・277 行のあたり）を、MODIFIED の例の数字に合わせる
  - 「取り込みが今の版の DB」を作るために `ingest_version` に `'4'` を直に入れているテストの準備（`src/spec-tests/untested-20260928/cli_status.test.ts`・`src/spec-tests/20261004-db-location/cli.test.ts`・`src/spec-tests/20261003-db-cli/cli_status.test.ts`・`src/test-helpers/redistributed-revisions-cli.ts`）を、`CURRENT_INGEST_VERSION` を使う形にする。直さないと、`--status` に `[WARN]` が出て、0.22.0 の実装 1 本目のときと同じように既存のテストが落ちる
- 全件の確かめ: 0.22.0 と 0.22.1 の `parseLawXml` を全件の zip で比べ、(a) 行の数・番号・見出しが全部同じこと、(b) 本文が変わる行は、空白と改行を除いた字を XML の文書の並びで読んだ字と一致させたときに 0.22.0 では一致しなかった行だけであること、(c) 変わる行の字の集まりが変わらないこと、を確かめ、変わった行の数を houki-hub の `docs/notes` に残す（0.21.1 のときと同じ確かめ方。Issue には書かない）
- 全件の解析の時間（VM で 46〜48 秒）を、置き換えの前後で測る

## 取り込みのとき（Publisher）

- `cli_bulk_download/spec.md` に、差分の spec.md の指示のとおり ADDED を足し、「できないこと」の 1 行を除いて 1 行を足し、処理の流れの図の番号を直す
- この差分のフォルダーを `specs/releases/v0.22.1/20261217-ingest-document-order/` へ移し（`git mv`）、この proposal.md の「状態」を取り込み済みにする
- `Closes #134` は実装 PR の本文に書く

## 人が判断すること

2026-12-17 02:30 JST に、shuji が 1〜6 を勧める案のとおりに決めた。残りは承認日だけ。

1. **0.22.0 の取り込み（Publisher）を先に済ませる。** 0.22.0 の 3 つの差分が `specs/current/` に入っておらず、`specs/releases/v0.22.0/` も無い。この差分は、除く「できないこと」の行と、取り込みの版（039）が current にあることを前提にしている。**勧める: この仕様 PR より前に、0.22.0 の取り込みのブランチ（例: `docs/20261217-publish-v0.22.0`）を別の会話で作ってマージする。** 取り込みを後にすると、この差分の「できないこと」の指示を当てる先が無く、`npx spec-ids next` も正しい番号を返さない。今のままでは `spec-ids check` も採番の衝突で止まる（下の「確かめた値」）
2. **文の途中の引用（`QuoteStruct`）の字を、文のどこに置くか（#134 の判断 1）。** **勧める: XML に書かれた位置のまま、区切りを足さずに置く。** 文の途中のルビ・数式（034・035）と同じ「XML に書かれた位置」の考え方で、字を足さないので検索の当たり外れが変わらない。改行を入れて文の後ろに置く案は、改行が「項・段落の境目」を表すという今の決まりが崩れるので採らない
3. **表の欄の区切りを本文に入れるか（#134 の判断 2）。** **勧める: この差分では入れない（今のまま区切りなし）。「できないこと」に書く。** 入れると、表を持つ全部の行の本文が変わり、「変わるのは並びの違う行だけ」を全件で確かめることができなくなる。要るなら別の Issue にする
4. **行の番号の振り方を、XML の順に変えるか。** 並びを保つ解析にすると、附則の別表・様式・付録や本則の別表類を XML の順に数えることもできるようになる。**勧める: 変えない。** 附則の別表の番号は `get_toc` の `appendices[].index` と `get_law` の `appendix` に同じ番号で渡しているので（GET-TOC-032）、取り込みだけ変えると、`search_fulltext` の `附則(<n>) 別表(<m>)` と取得のツールの番号がずれる。「できないこと」の行は残す
5. **取り込みの版の数字を書いた例をどうするか。** SEARCH-FULLTEXT-001・045 の例は `current_version: 4` を直に書いていて、受入テストも `toEqual({ db_version: 4, current_version: 4, outdated: false })` のように数字を直に書いている（下の「確かめた値」）。取り込みの版を 5 にすると、例もテストも今の振る舞いと合わなくなる。**勧める: 例の数字を 0.22.1 の値（5）に直す MODIFIED を、この差分に入れる（差分の `specs/search_fulltext/spec.md`）。** 別の案は、例を「今の取り込みの版」のように数字を書かない形に書き換えることで、取り込みの版を上げるたびの MODIFIED が要らなくなるが、例が具体的でなくなり、テストも書き換えが要るので、この差分では採らない。CLI-BULK-DOWNLOAD-039 は「0.22.0 は 4」の形で、0.22.1 の後も正しいので直さない
6. **版。** **勧める: 0.22.1（patch）。** 応答の形を変えない不具合の修正で、取り込みの版を上げた 0.21.1（#124）と同じ扱い
7. **承認日。** front matter の `approved` と `pr` を、shuji がマージの前に書く

## 確かめた値

| 何を | 結果 | いつ・どうやって | 使った仕様 ID |
| --- | --- | --- | --- |
| 並びの違う行 | 1,150,917 行のうち 517 行（条 370・別表 62・条の無い附則 85）。原因は文の途中の引用 435、交互の並び 82 | 2026-12-14 JST、全件の zip を v0.21.2 の `parseLawXml` で読み、XML を文書の並びで読んだ字と比べた（空白と改行を除く）。#134 の本文、houki-hub `docs/notes/2026-12-14-egov-ruby-checks.md` の「『並びだけ違う』行の原因」 | 040 |
| 0.22.0 の取り込みの読み方 | `xml-parser.ts` は `preserveOrder` なしの `XMLParser` で、`extractInlineText()` はオブジェクトのキーの順に字をつなぐ。附則の別表類と本則の別表類は、種類ごとの配列の順で番号を振る | 2026-12-17 02:20 JST、main `0f37d89` を読んだ | 040 |
| 附則の別表の番号と取得のツール | `src/services/law-tree.ts` の `SUPPL_APPENDIX_TAGS` は別表 → 様式 → 付録の順で、注記に「取り込みの `Suppl<n>_Appendix<m>` の `<m>` と同じ」とある | 同上 | 037、GET-TOC-032 |
| 取り込みの版 | `INGEST_VERSION = 4`（`src/services/bulk/ingester.ts`）。`CURRENT_INGEST_VERSION = 4`（`src/test-helpers/ingest-preamble-appendix-fixture.ts`） | 同上 | 039 |
| 取り込みの版を直に書いたテスト | `search_fulltext.test.ts`（20261214-ingest-preamble-appendix）の 166・176・269・277 行に `4`・`5` を直に書いている。`ingest_version` に `'4'` を入れるテストの準備が 4 ファイル（上の「実装の変更」） | 2026-12-17 02:40 JST、main `0f37d89` を `grep` | SEARCH-FULLTEXT-001・045 |
| `spec-ids check` | 0.22.0 の差分が `specs/changes/` に残ったままでは、「同じ箱（changes）に SPEC-EGOV-SEARCH-FULLTEXT-001・045 が 2 回ある（採番の衝突）」で止まる。この差分の MODIFIED と、0.22.0 の差分 `20261214-ingest-preamble-appendix` の同じ ID がぶつかるため。0.22.0 の取り込みが済めば解ける見込み（「人が判断すること」1） | 2026-12-17 02:50 JST、クラウドの作業場所に main `0f37d89` を取り、この差分を置いて `npx spec-ids check`（@shuji-bonji/spec-ids 0.4 系）を実行した | — |
| 0.21.1 の扱い | `specs/releases/v0.21.1/20261214-ruby-in-fulltext/proposal.md` は「0.21.1（patch）。不具合の修正。…`INGEST_VERSION` を 2 から 3 に上げる」 | 同上 | — |

## 確かめていない点

- 0.22.0 で足した行（前文 67・附則の別表類 2,454・書式と付録 1,100）のうち、並びが違う行の数。0.21.2 の 517 行は、これらの行を含まない。全件の確かめ（上の「実装の変更」）で数える
- 例の表の行。説明用の XML から組み立てた見込みで、0.22.0 で取り込んだ値ではない。#134 の例の法令（`347AC0000000057` など）の実際の本文は、この草案では確かめていない（e-Gov に VM から取得できず、取得のツールは本則の別表を返さないため）
- `preserveOrder: true` にしたときの解析の時間と、メモリの使い方

## この差分の外で見つけたこと

- **0.22.0 の取り込み（Publisher）が済んでいない。** 上の「人が判断すること」1
- 本則の別表の本文を取るツールが無い件は、houki-hub `docs/notes/issues-2026-12-16-egov-main-appendix/` に Issue の下書きがある（未投稿）。この差分は番号の振り方を変えないので、その Issue の「指し方」の判断には影響しない
