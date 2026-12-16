# 差分: cli_bulk_download（20261214-ingest-preamble-appendix）

`specs/current/cli_bulk_download/spec.md` に対する差分です。見出しの単位で置き換えます。

- `ADDED` の `### SPEC-…` は、current の「できること」の末尾に足す
- 冒頭の「関連する Issue」に `houki-egov-mcp #132・#133（0.22.0）` を足す
- 処理の流れの図の `法令と条の本文を入れる（011・012・013）` を `法令と条の本文を入れる（011・012・013・036・037・038）` に、`全件の取り込みでは同期の状態を書く（017）` を `全件の取り込みでは同期の状態と取り込みの版を書く（017・039）` にする
- 「できないこと」の末尾に、次の 3 行を足す
  - `号・表・引用された表（QuoteStruct）が交互に並ぶ箇所で、本文の字を XML と同じ順に並べること（同じ親の下の要素を種類ごとにまとめて読むため。字は全部入る。2026-12-14 の全件の zip で 517 行。houki-egov-mcp #134）`
  - `図（Fig）の中身を字にすること（書式・様式の多くは図だけで、題だけの行になる。SPEC-EGOV-CLI-BULK-DOWNLOAD-037・038）`
  - `附則の別表・様式・付録に、XML に書かれた順で番号を振ること（SPEC-EGOV-CLI-BULK-DOWNLOAD-037。別表 → 様式 → 付録の順に振る）`

## ADDED

### SPEC-EGOV-CLI-BULK-DOWNLOAD-036 前文を 1 行として取り込む

XML に前文（`Preamble`）がある法令は、前文を 1 行として取り込む。

- 番号は `Preamble`、条の見出しは `NULL`、編章節の見出しは `前文`
- 本文は、前文の段落（`Paragraph`）の文を、段落ごとに改行でつないだもの
- 前文の無い法令と、前文に字が無い法令では、この行を作らない
- ルビ・上付き・下付きなどの字の扱いは、条の本文と同じ（SPEC-EGOV-CLI-BULK-DOWNLOAD-034・035）

取り込んだ前文は、条の本文と同じく、全文検索の索引から語で引ける（SPEC-EGOV-CLI-BULK-DOWNLOAD-013）。

例: 日本国憲法（`321CONSTITUTION`）の前文は段落が 4 つで、`article_num: "Preamble"`、`caption: NULL`、`chapter_path: "前文"`、`body_raw` が 4 行（1 行目は `日本国民は、正当に選挙された国会における代表者を通じて行動し、…` で始まる）の行になる（XML は 2026-12-14 JST に e-Gov の全件の zip で確かめた）。e-Gov の全件の zip（2026-12-14 JST）では、前文は 67 本の XML（54 法令）にあり、合わせて 33,147 字だった。v0.21.2 までは前文を取り込まず、`search_fulltext { keyword: "正当に選挙された国会における代表者" }` は 0 件だった（#132）。

### SPEC-EGOV-CLI-BULK-DOWNLOAD-037 附則の別表・様式・付録を、附則ごとの番号を付けて取り込む

附則（`SupplProvision`）の中の別表（`SupplProvisionAppdxTable`）・様式（`SupplProvisionAppdxStyle`）・付録（`SupplProvisionAppdx`）を、1 つにつき 1 行として取り込む。

- 番号は `Suppl<附則の順番>_Appendix<附則の中での番号>`（例: `Suppl1_Appendix1`）。附則の順番は附則の条（SPEC-EGOV-CLI-BULK-DOWNLOAD-012）と同じ
- 附則の中での番号は、その附則の別表を出現順に数え、続けて様式を出現順に、続けて付録を出現順に数えた通し番号（1 始まり）。XML で別表と様式が交互に並んでいても、この順で数える
- 条の見出しは、その要素の題（別表は `SupplProvisionAppdxTableTitle`、様式は `SupplProvisionAppdxStyleTitle`、付録は `ArithFormulaNum`。例: `附則別表`）。題が無ければ `NULL`
- 編章節の見出しは、附則の見出し（例: `附　則`。附則の条と同じ）
- 本文は、題を除いた字を、区切りを入れずにつないだもの（本則の別表と同じ）。関係する条の表記（`RelatedArticleNum`。例: `（附則第二条関係）`）は本文の先頭に入る。図（`Fig`）は字にしない
- 題も本文も空の要素は行にしない。行にしない要素も、附則の中での番号には数える
- 附則に条があるかどうか（SPEC-EGOV-CLI-BULK-DOWNLOAD-012 の `Suppl<附則の順番>_intro` の行を作るかどうか）は、この行があっても変わらない。条を持たず段落だけの附則に別表があるときは、`Suppl<附則の順番>_intro` の行と、別表の行の両方を作る

例（XML は 2026-12-14 JST に e-Gov の全件の zip で確かめた。行は XML から組み立てた見込みで、0.22.0 で取り込んだ値ではない）:

| 法令と附則 | XML | 行 |
| --- | --- | --- |
| 運輸事業の振興の助成に関する法律施行規則（`423M60000808001`）の 1 本目の附則 | 条 2 つと、`<SupplProvisionAppdxTableTitle>附則別表</…>`・`<RelatedArticleNum>（附則第二条関係）</…>`・表 | `Suppl1_1`・`Suppl1_2`（今までどおり）と、`article_num: "Suppl1_Appendix1"`、`caption: "附則別表"`、`chapter_path: "附　則"`、`body_raw` が `（附則第二条関係）交付年度の前々年度における営業用バス等の軽油使用量の総計の…` で始まる行 |
| 排水基準を定める省令（`346M50000002035`）の 6 本目の附則（`AmendLawNum="昭和五一年六月二四日総理府令第三七号"`） | 段落 4 つ（条は無い）と、`附則別表` | `Suppl6_intro`（今までどおり）と、`Suppl6_Appendix1`（`caption: "附則別表"`、`body_raw` が `項目業種許容限度…` で始まる） |
| 海洋汚染等及び海上災害の防止に関する法律施行規則（`346M50000800038`）の 84 本目の附則 | 附則別表第一〜第四と、附則第一号様式〜第四号様式（第二号様式が 2 つ）の 9 つ | 別表が `Suppl84_Appendix1`〜`Suppl84_Appendix4`、様式が `Suppl84_Appendix5`〜`Suppl84_Appendix9` |

e-Gov の全件の zip（2026-12-14 JST）では、附則の別表が 2,020（7,271,434 字）、附則の様式が 432（14,427 字。うち 51 は題のほかに字が無い）、附則の付録が 2（692 字）あった。別表・様式・付録のうち 2 種類以上を持つ附則は、別表類を持つ附則 918 本のうち 5 本だった。v0.21.2 までは取り込まず、`search_fulltext { keyword: "営業用バスの標準軽油使用量" }` は 0 件だった（#132）。

### SPEC-EGOV-CLI-BULK-DOWNLOAD-038 別記の書式と付録を、別表の番号の続きで取り込む

本則の後ろに置かれた書式（`AppdxFormat`）と付録（`Appdx`）を、別表（SPEC-EGOV-CLI-BULK-DOWNLOAD-012）と同じ形の行として取り込む。

- 番号は `Appendix<別表の順番>`。順番は、別表（`AppdxTable`）・別記（`AppdxNote`）・別図（`AppdxFig`）・様式（`AppdxStyle`）を今までどおりの順で数えた後に、書式を出現順に、続けて付録を出現順に数える。書式と付録を足しても、今までの別表・別記・別図・様式の番号は変わらない
- 条の見出しと編章節の見出しは、その要素の題（書式は `AppdxFormatTitle`、付録は `ArithFormulaNum`。例: `別紙書式`、`付録第一`）
- 本文は、題を除いた字を、区切りを入れずにつないだもの。関係する条の表記（`RelatedArticleNum`）は本文の先頭に入る。図（`Fig`）は字にしない
- 題も本文も空の要素は行にしない。行にしない要素も、順番には数える

例（XML は 2026-12-14 JST に e-Gov の全件の zip で確かめた。行は XML から組み立てた見込みで、0.22.0 で取り込んだ値ではない）:

| 法令 | XML | 行 |
| --- | --- | --- |
| 森林の保健機能の増進に関する特別措置法施行規則（`402M50000200018`） | 別表 1 つ、付録第一、付録第二 | `Appendix1`（別表。今までどおり）、`Appendix2`（`caption: "付録第一"`、`body_raw` が `（第二条関係）（ΣＡｉ＋ΣＢｉ）／（ΣＡｉ／０．１＋ΣＢｉ／０．３）…` で始まる）、`Appendix3`（`caption: "付録第二"`） |
| 森林環境税及び森林環境譲与税に関する法律に基づく森林環境税に係る徴収金の納付手続の特例に関する省令（`506M60000040008`） | `<AppdxFormatTitle>別紙書式</…>` と、図だけの書式 | `Appendix1`（`caption: "別紙書式"`、`body_raw` は空文字） |

e-Gov の全件の zip（2026-12-14 JST）では、別記の書式が 1,092（5,652 字。うち 566 は題のほかに字が無い）、付録が 8（1,042 字）あった。

### SPEC-EGOV-CLI-BULK-DOWNLOAD-039 全件の取り込みが終わると、取り込みの版を DB に記録する

`--bulk-download-everything` は、CSV のすべての行を処理し終えたとき（SPEC-EGOV-CLI-BULK-DOWNLOAD-033 の後。同期の状態を書く SPEC-EGOV-CLI-BULK-DOWNLOAD-017 と同じとき）に、この houki-egov-mcp の取り込みの版を DB に記録する（SPEC-EGOV-DB-SCHEMA-030）。

- 取り込みの版は、取り込みのしかた（XML の読み方や字のそろえ方）を変えるたびに 1 ずつ上げる整数で、0.22.0 は 4（0.21.1・0.21.2 は 3）。SPEC-EGOV-CLI-BULK-DOWNLOAD-014 の「取り込みのしかたが変わった版でやり直すと全件を入れ直す」と同じ版
- 全件が `unchanged` でも、`failed` が 1 件以上あっても記録する
- zip の取得に失敗したとき、CSV が使えないとき（SPEC-EGOV-CLI-BULK-DOWNLOAD-010）など、取り込みが最後まで進まずに終わったときは記録しない
- `--bulk-download-by-date` と `--sync` は、この記録を作らず、書き換えない（差分の zip に入っている法令しか入れ直さないので、記録を上げると、前の取り込みの行が残ったまま新しい版と記録されるため）

この記録は、`search_fulltext`（SPEC-EGOV-SEARCH-FULLTEXT-045）と `--status`（SPEC-EGOV-CLI-STATUS-015）が、入れ直しを案内するかどうかを決めるために読む。

例: 0.21.2 で作った DB（記録が無い）に、0.22.0 の `--bulk-download-everything` を実行すると、全件が入れ直され、記録は `4` になる。その DB に 0.22.0 の `--sync` を実行しても、記録は `4` のまま。0.21.2 で作った DB に 0.22.0 の `--sync` だけを実行しても、記録は無いまま（v0.21.2 までは、取り込みの版を DB に記録していなかった。#133）。
