---
approved: 2026-12-16
pr: 136
implementation: required
targets: [cli_bulk_download, search_fulltext, db_schema, cli_status]
---

# 変更: 前文・附則の別表・書式・付録を全文検索の DB に取り込み、取り込みが古い DB を引いたときは入れ直しを案内する（egov #132・#133）

- 対象: `specs/current/cli_bulk_download/spec.md`、`specs/current/search_fulltext/spec.md`、`specs/current/db_schema/spec.md`、`specs/current/cli_status/spec.md`
- 実装の変更の補足: 下の「実装の変更」
- 状態: 草案（「人が判断すること」は 2026-12-16 JST に決定を反映済み。承認待ち）
- 起こした日: 2026-12-14（JST）
- 起こした役: Spec Steward
- 対象 Issue: houki-egov-mcp #132（前文と附則の別表が全文検索の DB に入っておらず、`search_fulltext` で当たらない）の取り込みと検索の部分、houki-egov-mcp #133（取り込みの版が古い DB を引いたとき、`search_fulltext` の応答で入れ直しを案内する）
- 前提: main（`d31ed1f`、v0.21.2）から切り、2026-12-16 JST に main（`508d6be`。#135 の `chore/sync-version` が入った後）の上へ載せ直した。`specs/changes/` にほかの差分は無い
- 対になる差分: `20261214-read-preamble-suppl-appendix`（#132 の、`get_toc`・`get_law`・`get_law_range` で前文と附則の別表を読む部分）。同じ版で出す。この差分だけを先に実装しても動く
- 版: 0.22.0（minor）。`INGEST_VERSION` を 3 から 4 に上げる。DB のスキーマの版（3）は変えない。利用者は `--bulk-download-everything` のやり直しが 1 回要る

## なぜ変えるか

e-Gov の法令 XML にある前文・附則の別表・附則の様式・別記の書式・付録は、取り込みの対象に入っておらず、`search_fulltext` で当たらない（#132）。利用者は 0 件を「その語を含む条文は無い」と読むが、実際は取り込んでいない部分がある。附則の別表には、経過措置の基準値や俸給のように、そこにしか無い数値が入っている。

取り込みの規則を変えると、利用者が `--bulk-download-everything` をやり直すまで、DB の行は前の規則のまま残る。今の `search_fulltext` はその DB をそのまま引き、応答には何も出ない（#133）。0.21.1（#124）でも同じことが起きていて、入れ直しの案内は README と CHANGELOG にしか無い。

## 今の動き（v0.21.2）

- 取り込み: 法令名・制定文・本則の条・附則の条と直下の項・別表（`AppdxTable`）・別記（`AppdxNote`）・別図（`AppdxFig`）・様式（`AppdxStyle`）だけを読む。前文（`Preamble`）・附則の別表（`SupplProvisionAppdxTable`）・附則の様式（`SupplProvisionAppdxStyle`）・附則の付録（`SupplProvisionAppdx`）・別記の書式（`AppdxFormat`）・付録（`Appdx`）は読まない
- `search_fulltext { keyword: "正当に選挙された国会における代表者" }`（日本国憲法の前文の一節）と `{ keyword: "営業用バスの標準軽油使用量" }`（附則別表の中の語）は、どちらも `source: "bulk"`、`count: 0`
- `INGEST_VERSION` は `content_hash` に混ぜているだけで、DB のどこにも値として書いていない。サーバーは、DB がどの版の取り込みで作られたかを知ることができない

## 変えた後の動き

shuji の決定（2026-12-14 JST）: 取り込む範囲は全部。入れ直しの案内は #132 と同じ版に入れる。取り込んだ行の並びが XML と違う件（#134）は、この版では直さず「できないこと」に書く。

1. **前文を取り込む（CLI-BULK-DOWNLOAD-036）。** 1 法令につき 1 行。`search_fulltext` は条番号を `前文` と返す（SEARCH-FULLTEXT-004）
2. **附則の別表・様式・付録を取り込む（037）。** 1 つにつき 1 行。附則 1 本の中で、別表 → 様式 → 付録の順に通し番号を振る。`search_fulltext` は `附則(<n>) 別表(<m>)` と返す
3. **別記の書式と付録を取り込む（038）。** 本則の別表と同じ形の行で、番号は今の別表の番号の続き。今ある別表の番号は変わらない
4. **全件の取り込みが終わると、取り込みの版を DB に記録する（039、DB-SCHEMA-030）。** `--sync` と `--bulk-download-by-date` は記録を変えない
5. **取り込みの版の記録が無いか古い DB を引いたとき、`search_fulltext` は結果を返したうえで、入れ直しを案内する（SEARCH-FULLTEXT-045）。** `note` と `next_actions` に入れ直しのコマンド、`ingest` に版の数字を入れる。`search_law` には切り替えない
6. **`--status` も同じ場面で `[WARN]` を 1 行出す（CLI-STATUS-015）**

## 変わる仕様 ID

| 種類 | 仕様 ID |
| --- | --- |
| ADDED | SPEC-EGOV-CLI-BULK-DOWNLOAD-036・037・038・039、SPEC-EGOV-SEARCH-FULLTEXT-045、SPEC-EGOV-DB-SCHEMA-030、SPEC-EGOV-CLI-STATUS-015 |
| MODIFIED | SPEC-EGOV-SEARCH-FULLTEXT-001（応答のフィールドの表に `ingest`・`note`・`next_actions` を足す）、SPEC-EGOV-SEARCH-FULLTEXT-004（条番号の表示に前文と附則の別表を足す） |
| REMOVED | なし |

ADDED 7、MODIFIED 2、REMOVED 0。新しい番号は、その機能の `specs/` と `src/` にある最大の番号の次にした（2026-12-14 JST に `grep` で確かめた。`npx spec-ids next` は実行していない。下の「確かめていない点」）。

## 変わらない振る舞い

- DB のスキーマの版（3）と、テーブル・列の形。`schema_meta` に行が 1 つ増えるだけ
- 今ある行の番号と中身（本則の条、附則の条、条の無い附則の `Suppl<n>_intro`、別表の `Appendix<n>`）。足す行のほかは、0.21.2 の取り込みと 1 字も変わらない
- 版が同じでない DB（スキーマの版が 3 でない）の扱い（SEARCH-FULLTEXT-040・044）
- `search_fulltext` の並べ替えと `score`。附則の別表の行は、附則の条と同じく `supplementary_provision` の扱いになる
- `freshness` のキー（SEARCH-FULLTEXT-023・043）。取り込みの版は `freshness` に入れず、`ingest` に入れる
- 取り込みの版の記録が今の版と同じ DB を引いたときの応答（`ingest` が増えるだけで、`note` と `next_actions` は付かない）

## 互換性（0.22.0 の CHANGELOG に書くもの）

| 場面 | 0.21.2 | 0.22.0 |
| --- | --- | --- |
| 0.21.2 までに作った DB を、0.22.0 の `search_fulltext` で引く | 結果だけを返す | 結果に加えて、`ingest: { db_version: null, current_version: 4, outdated: true }`、入れ直しを案内する `note` と `next_actions` を返す |
| 0.22.0 の `--bulk-download-everything` で入れ直した DB を引く | — | `ingest: { db_version: 4, current_version: 4, outdated: false }`。`note` と `next_actions` は無い |
| `search_fulltext { keyword: "正当に選挙された国会における代表者" }`（入れ直した DB） | 0 件 | 日本国憲法の `article_num: "前文"` のヒット |
| `search_fulltext { keyword: "営業用バスの標準軽油使用量" }`（入れ直した DB） | 0 件 | 運輸事業の振興の助成に関する法律施行規則の `article_num: "附則(1) 別表(1)"` のヒット |
| `--status`（0.21.2 までに作った DB） | 警告なし | `[WARN] この DB は、houki-egov-mcp を更新する前に取り込んだものです。…` の 1 行 |
| 0.22.0 の DB を 0.21.2 以前で引く | — | 引ける。前文の行は `Preamble`、附則の別表の行は `附則(1) Appendix1` と表示される（0.21.2 は新しい行の表示の形を知らないため） |

応答にフィールドが増え、LLM への案内が増えるので、版は minor にする。

## 実装 PR で直す文書

| # | 場所 | 直すこと |
| --- | --- | --- |
| 1 | CHANGELOG 0.22.0 | `Added` に #132（取り込みの範囲）と #133（入れ直しの案内）。上の「互換性」の表。入れ直しが要ること |
| 2 | README の「CLI（ローカル DB の構築）」 | 0.21.2 以前に作った DB は 0.22.0 で `--bulk-download-everything` を 1 回実行すること。入れ直すまでは `search_fulltext` の応答が案内すること |
| 3 | README の `search_fulltext` の段落 | 前文・附則の別表も探すこと。`article_num` の形に `前文` と `附則(<n>) 別表(<m>)` を足す |
| 4 | `src/tools/definitions.ts` の `search_fulltext` の description | 取り込みが古い DB では `note` で入れ直しを案内すること |
| 5 | `src/services/bulk/ingester.ts` の `INGEST_VERSION` の注記 | 4 の行を足す |
| 6 | houki-research-skill `docs/NOTES.md` | 入れ直しの案内を「`search_fulltext` の応答の `note` に従う」に書き換える。`scripts/mcp-refs.config.json` と `mcp-snapshots/` を 0.22.0 に上げる。houki-research-skill のブランチで行う |
| 7 | houki-hub `scripts/reference-examples/houki-egov/ja/search_fulltext.md` | 前文と附則の別表のヒットの例を実測で足す |

## 実装の変更

- `src/services/bulk/xml-parser.ts`: `Preamble`・`SupplProvisionAppdxTable`・`SupplProvisionAppdxStyle`・`SupplProvisionAppdx`・`AppdxFormat`・`Appdx` を読む。**附則に条があるかの判定（`Suppl<i>_` で始まり `_intro` で終わらない行があるか）を、附則の別表の行に当たらない形に直す。** 直さないと、条の無い附則の行（`Suppl<i>_intro`）が 257 行作られなくなる（下の「確かめた値」）
- `src/services/bulk/ingester.ts`: `INGEST_VERSION` を 4 にする。全件の取り込み（`fullSnapshot: true`）の終わりに `schema_meta` の `ingest_version` を書く
- `src/services/law-search.ts` の `formatArticleNumForDisplay()`: `Preamble` と `Suppl<n>_Appendix<m>` の形を足す。`Suppl<n>_Appendix<m>` は、今の附則の条の形（`^Suppl(\d+)_(.+)$`）より先に判定する
- `src/tools/handlers.ts` の `handleSearchFulltext()`: 取り込みの版を読み、`ingest`・`note`・`next_actions` を組み立てる。DB には書き込まない（SEARCH-FULLTEXT-039）
- `src/cli/index.ts` の `--status`: `[WARN]` の 1 行
- 受入テスト: `src/spec-tests/20261214-ingest-preamble-appendix/` に、ADDED の 7 件と MODIFIED の 2 件を書く。036〜038 は説明用の XML を zip にして取り込み、行の番号・見出し・本文を確かめる。045 は `ingest_version` の行が無い DB・`3` の DB・`4` の DB・`5` の DB を作って呼ぶ。既存のテストの期待値は変えない
- 0.21.2 と 0.22.0 の `parseLawXml` を全件で比べ、足した行のほかに変わった行が無いことを確かめる（0.21.1 のときと同じ確かめ方）

## 取り込みのとき（Publisher）

- 4 つの spec.md に、差分の spec.md の指示のとおり ADDED を足し、MODIFIED を置き換える
- `cli_bulk_download` の「できないこと」に、差分の spec.md に書いた 3 行を足す。処理の流れの図の `法令と条の本文を入れる（011・012・013）` を `（011・012・013・036・037・038）` に、`全件の取り込みでは同期の状態を書く（017）` を `全件の取り込みでは同期の状態と取り込みの版を書く（017・039）` にする
- `search_fulltext` の「できないこと」に、差分の spec.md に書いた 1 行を足す
- この差分のフォルダーを `specs/releases/v0.22.0/20261214-ingest-preamble-appendix/` へ移し（`git mv`）、この proposal.md の「状態」を取り込み済みにする
- `Closes #133` は実装 PR の本文に書く。#132 は、対になる差分（`20261214-read-preamble-suppl-appendix`）の実装 PR で閉じる

## 人が判断すること

2026-12-16 JST に、shuji が 1〜12 を勧める案のとおりに決めた。残りは承認日だけ。

1. **取り込む範囲は全部。** shuji の決定（2026-12-14 JST）
2. **入れ直しの案内（#133）を同じ版に入れる。** shuji の決定（2026-12-14 JST）
3. **並びの違い（#134）は直さず「できないこと」に書く。** shuji の決定（2026-12-14 JST）
4. **附則の別表の番号の振り方。** 取り込みは、同じ附則の中の別表・様式・付録が XML でどの順に並んでいたかを知ることができない（fast-xml-parser がタグごとにまとめるため。#134 と同じ原因）。そのため、別表 → 様式 → 付録の順に通し番号を振る。本則の別表の番号（別表 → 別記 → 別図 → 様式）と同じ考え方。3 種類が混ざる附則は全件で 5 本だけ（下の「確かめた値」）。**決定: この振り方**（shuji の決定、2026-12-16 JST）
5. **本則の書式と付録の番号は、今の別表の番号の続きにする。** 今ある `Appendix<n>` の番号を変えないため。書式や付録も `search_fulltext` では `別表(<番号>)` と表示される（今も別記・別図・様式が `別表(<番号>)`）。題は `caption` で分かる。**決定: 続きにする**（shuji の決定、2026-12-16 JST）
6. **案内の文。** `note` は LLM が読み、ほぼそのまま利用者に伝える。「版」や `INGEST_VERSION` という語を使わず、「houki-egov-mcp を更新する前に取り込んだ DB で、検索に出ない部分があることがある。次のコマンドを 1 回実行する」と書いた（SEARCH-FULLTEXT-045 の文）。かかる時間は「10 分ほど」と書いた（Mac で 9 分 12 秒の実測から）。**決定: この文（「10 分ほど」を書く）**（shuji の決定、2026-12-16 JST）。`--status` の `[WARN]`（CLI-STATUS-015）も同じく、「版」という語と版の数字を入れない（最初の草案では `（取り込みの版: <DB の値>、今の版: 4）` を入れていたのを、2026-12-16 JST に shuji の決定に合わせて除いた）
7. **版の数字は `ingest` に入れる。** #133 の「`freshness` にも欄を足すか」は、`freshness`（同期の日付の鮮度）と意味が違うので、別のキーにした。`freshness` の 5 つのキー（SEARCH-FULLTEXT-043）は変えない。**決定: `ingest`**（shuji の決定、2026-12-16 JST）
8. **DB の取り込みの版のほうが新しいとき（新しい houki-egov-mcp で作った DB を古い版で引く）は、案内を出さない。** 引いた結果は正しく、利用者がすることが無いため。`ingest.outdated` は `false`。**決定: 出さない**（shuji の決定、2026-12-16 JST）
9. **`--sync` を重ねても案内は消えない。** `--sync` は変わった法令しか入れ直さないので、記録を上げない。全件の取り込みを 1 回実行するまで案内が出続ける。**決定: このまま**（shuji の決定、2026-12-16 JST）
10. **0 件のときとヒットがあるときで、文を変えない。** どちらも「検索に出ない部分があることがある」で足りる。**決定: 変えない**（shuji の決定、2026-12-16 JST）
11. **`--sync` の終わりにも `[WARN]` を出すか。** この差分では `--status` だけにした。`--sync` を定期的に回す利用者には届くが、仕様 ID が 1 つ増える。**決定: 入れない**（shuji の決定、2026-12-16 JST）
12. **本文も題も空の要素は行にしない。** 書式 1,092 件のうち 566 件、附則の様式 432 件のうち 51 件は、題のほかに字が無い（図だけ）。題があれば、本文が空でも行にする（題で探せるため）。**決定: この形**（shuji の決定、2026-12-16 JST）
13. **承認日。** front matter の `approved` と `pr` を、shuji がマージの前に書く

## 確かめた値

| 何を | 結果 | いつ・どうやって | 使った仕様 ID |
| --- | --- | --- | --- |
| 足す行と字数（全件の zip、XML 10,315 本。字数は空白を除く、題は含まない） | 前文 67 行・33,147 字、附則の別表 2,020 行・7,271,434 字、附則の様式 432 行・14,427 字、別記の書式 1,092 行・5,652 字、付録 8 行・1,042 字、附則の付録 2 行・692 字。今の取り込みは 1,150,917 行・433,827,251 字 | 2026-12-14 18:00 JST 頃、VM に置いた v0.21.2 の複製に試作を足して `parseLawXml` を全件に通した | 036・037・038 |
| DB の大きさ | 手元の DB は 6,706,450,432 バイト。足す行だけを入れた DB は 49.1 MB（0.7%）。279 法令で足す前後を比べた比率を全件に当てると 57〜66 MB | 同上。houki-hub `docs/notes/2026-12-14-egov-ruby-checks.md` の「#132 の判断のための実測」 | 036・037・038 |
| 取り込みの時間 | 全件の解析は 48.3 秒 → 46.9〜48.8 秒（差は測れない）。足す行の書き込みは約 6 秒増（VM） | 同上 | 036・037・038 |
| 附則に条があるかの判定 | 附則の別表の行の番号を `Suppl<i>_…` の形にして、判定を直さずに取り込むと、条の無い附則の行が 1,150,917 → 1,150,660（257 行減） | 同上（試作の 1 回目） | 037 |
| 前文の形 | 日本国憲法（`321CONSTITUTION`）の `Preamble` は `Paragraph` 4 つ（285・206・110・42 字）。`ParagraphNum` は 4 つとも空 | 2026-12-14 21:55 JST、全件の zip | 036 |
| 前文が検索で当たらない | `search_fulltext { keyword: "正当に選挙された国会における代表者" }` が `source: "bulk"`、`count: 0` | 2026-12-14 17:20 JST、houki-egov-dev 0.21.2（#132 の本文） | 036 |
| 附則の別表が検索で当たらない | `search_fulltext { keyword: "営業用バスの標準軽油使用量" }` が `source: "bulk"`、`count: 0` | 2026-12-14 18:04 JST、houki-egov-dev 0.21.2 | 037 |
| 附則の別表の形 | 運輸事業の振興の助成に関する法律施行規則（`423M60000808001`）の 1 本目の附則は、`Article` 2 つと `SupplProvisionAppdxTable` 1 つ。別表は `<SupplProvisionAppdxTableTitle>附則別表</…>`、`<RelatedArticleNum>（附則第二条関係）</…>`、`TableStruct` | 2026-12-14 21:55 JST、全件の zip | 037 |
| 別表・様式・付録が混ざる附則 | 別表類を持つ附則 918 本のうち、2 種類以上を持つのは 5 本。海洋汚染等及び海上災害の防止に関する法律施行規則（`346M50000800038`）の 84 本目の附則は、附則別表第一〜第四と、附則第一号様式〜第四号様式（第二号様式が 2 つ）の 9 つ | 同上 | 037 |
| 本則の付録の形 | 森林の保健機能の増進に関する特別措置法施行規則（`402M50000200018`）は、`AppdxTable`（別表）1 つと `Appdx`（付録第一・付録第二）2 つ。付録は `<ArithFormulaNum>付録第一</…>`、`<RelatedArticleNum>（第二条関係）</…>`、`ArithFormula`、`List` | 同上 | 038 |
| 別記の書式の形 | 森林環境税…徴収金の納付手続の特例に関する省令（`506M60000040008`）の `AppdxFormat` は、`<AppdxFormatTitle>別紙書式</…>` と、図（`Fig`）だけの `FormatStruct` | 同上 | 038 |
| 書式・付録と、今の別表類の両方を持つ法令 | 35 本（版の重複を含む） | 同上 | 038 |
| 今の別表の行の形 | 排水基準を定める省令（`346M50000002035`）の `Appendix1` は、`caption: "別表第一"`、`chapter_path: "別表第一"`、`body_raw` が `（第一条関係）有害物質の種類許容限度カドミウム…` で始まる（関係する条の表記は本文の先頭に入る） | 2026-12-14 21:52 JST、手元の DB（`last_full_dl_at: 2026-12-14T05:30:23.117Z`）を読み取り専用で引いた | 037・038 |
| `INGEST_VERSION` の記録 | `src/` で `INGEST_VERSION` を使うのは `src/services/bulk/ingester.ts` の 3 か所（定義、`contentHashOf()`、注記）。`schema_meta` に書く箇所は `schema_version` だけ | 2026-12-14 19:26 JST、main `d31ed1f` を `grep` | 039、DB-SCHEMA-030 |
| 手元の DB の `schema_meta` | `[('schema_version', '3')]` の 1 行だけ | 2026-12-14 17:46 JST、手元の DB を読み取り専用で引いた | DB-SCHEMA-030 |
| `search_fulltext` の DB を引いた応答のキー | `keyword`・`source`・`count`・`hits`・`freshness`・`filters`（と、該当するときの `expanded_keywords`・`law_scope`・`short_tokens`）。`note` と `next_actions` は無い | 2026-12-14 21:53 JST、houki-egov-dev 0.21.2 の `{ keyword: "排水基準を定める省令 カドミウム及びその化合物" }` | SEARCH-FULLTEXT-001・045 |

## 確かめていない点

- 全件を入れた DB どうしで比べた、取り込みの前後の大きさと時間（Mac での実行）。VM の空きが足りず、足す行だけの DB と、279 法令の DB で測った
- 0.21.2 までに作った DB を、新しい版で実際に引いたときの応答（コードの注記からは、そのまま引けると読める）
- `npx spec-ids next` で取った番号。手元の `node_modules` を使わず、`specs/` と `src/` の最大の番号から決めた。実装の前に `npx spec-ids check` を通す
- 0.22.0 の DB を 0.21.2 で引いたときの表示（「互換性」の最後の行）。`formatArticleNumForDisplay()` を読んだ範囲の判断

## この差分の外で見つけたこと

- **本則の別表の本文を返すツールが無い。** `search_fulltext { keyword: "排水基準を定める省令 カドミウム及びその化合物" }` は `article_num: "別表(1)"` のヒットを返すが、`get_toc` の目次に別表は出ず（`toc` は第1条・第2条の 2 件）、`get_law`・`get_law_range` にも別表を指す引数が無い（2026-12-14 21:53 JST、houki-egov-dev 0.21.2）。本則の別表は最大で 452,151 字あり、文字数の上限の決め方が要るので、この差分には入れていない。Issue に起こす（shuji の決定、2026-12-16 JST）。下書きは houki-hub `docs/notes/issues-2026-12-16-egov-main-appendix/`
- 取り込んだ行の並びが XML と違う件は #134 に起こした（517 行。字の欠けは無い）
- **本則の書式と付録（038）も、本文を取るツールが無い行になる。** 038 で取り込む本則の書式（全件の zip で 1,092 件）と付録（8 件）は、`search_fulltext` で `別表(<n>)` として当たるようになるが、上の本則の別表と同じく、`get_toc`・`get_law`・`get_law_range` のどれでも本文を取れない。本則の別表を取るツールを Issue に起こすかの判断（対になる差分の「人が判断すること」3）の材料になる
