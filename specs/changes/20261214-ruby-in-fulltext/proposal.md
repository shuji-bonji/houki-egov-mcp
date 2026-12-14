---
approved: 2026-12-14
pr: 125
implementation: required
targets: [cli_bulk_download]
---

# 変更: 一括ダウンロードの取り込みで、振り仮名を捨て、振り仮名の付く字を文の中の元の位置に置く（egov #124）

- 対象: `cli_bulk_download` の `specs/current/cli_bulk_download/spec.md`
- 実装の変更の補足: 下の「実装の変更」
- 状態: 草案
- 起こした日: 2026-12-14（JST）
- 起こした役: Spec Steward
- 対象 Issue: houki-egov-mcp #124（全文検索データで、振り仮名の付く字が条の先頭に移り、本文から抜ける）
- 前提: main（`1ccd010`、v0.21.0）から切った。`specs/changes/` にほかの差分は無い
- 版: 0.21.1（patch）。不具合の修正。DB のスキーマの版（3）は変えない。`INGEST_VERSION` を 2 から 3 に上げる

## なぜ変えるか

e-Gov の法令 XML は、常用漢字でない字などに振り仮名を付けている（例: 刑法 62 条 `正犯を<Ruby>幇<Rt>ほう</Rt></Ruby>助した者は、従犯とする。`）。v0.21.0 の `--bulk-download-everything`・`--bulk-download-by-date`・`--sync` でこの条を取り込むと、`articles.body_raw` が `ほう幇正犯を助した者は、従犯とする。` になる。読み（`ほう`）と字（`幇`）が文の先頭に移り、字のあった位置からは抜けるので、`search_fulltext` で `幇助` を探しても刑法 62 条が当たらない。条の見出し（`articles.caption`）も `（幇助）` が `ほう幇（助）` になる。

Issue #124 の報告では、民法 93 条の見出しが `り裡（心留保）` になり、`search_fulltext` の `民法 心裡留保` が 0 件だった。「見出しか本文がひらがな＋漢字で始まる条」は現行の法令で 1,822 条（775 法令）あり、崩れている条はこれ以下（報告者の実測。2026-12-14 に作った DB、`schema_version` 3）。

## 今の動き（v0.21.0）

- `src/services/bulk/xml-parser.ts` は fast-xml-parser を `preserveOrder` なしで使う。この設定では、文の中に要素が混ざっていると、要素ごとのキーと、残りの字をまとめた `#text` に分かれ、要素が文のどこにあったかが残らない。`<Sentence>正犯を<Ruby>幇<Rt>ほう</Rt></Ruby>助した者は、従犯とする。</Sentence>` は `{"Ruby":{"Rt":"ほう","#text":"幇"},"#text":"正犯を助した者は、従犯とする。"}` になる
- `extractInlineText` はこのオブジェクトのキーを順に連結するので、`Rt` → `Ruby` の字 → 残りの字の順になり、`ほう幇正犯を助した者は、従犯とする。` ができる
- 文の中の上付き（`Sup`）・下付き（`Sub`）・傍線（`Line`）も同じ理由で文の先頭に移る（作った XML で確かめた。下の「確かめた値」）
- `specs/current/` には、振り仮名・上付き・下付き・傍線の扱いを書いた文が無い

## 変えた後の動き

1. **振り仮名（`Rt` の中身）は取り込まない（034）。** 振り仮名の付く字は、XML に書かれた位置のまま前後の字とつなげる。条の見出し・条の本文・編章節の見出しの並び・法令名・制定文に同じ規則を使う
2. **文の途中の上付き・下付き・傍線の字は、捨てずに元の位置に置く（035）。**
3. **`INGEST_VERSION` を 3 にする。** 0.21.1 で `--bulk-download-everything` をやり直すと、XML が同じでも全件を入れ直す（SPEC-EGOV-CLI-BULK-DOWNLOAD-014 の最後の文のとおり。014 は変えない）

## 変わる仕様 ID

| 種類     | 仕様 ID                                                           |
| -------- | ----------------------------------------------------------------- |
| ADDED    | SPEC-EGOV-CLI-BULK-DOWNLOAD-034・SPEC-EGOV-CLI-BULK-DOWNLOAD-035 |
| MODIFIED | なし                                                              |
| REMOVED  | なし                                                              |

ADDED 2、MODIFIED 0、REMOVED 0。触る dir は `cli_bulk_download` だけ。ID は `npx spec-ids next cli_bulk_download` で取った（2026-12-14 JST。034 が返り、035 はその次）。

## 変わらない振る舞い

- 条の分け方、条番号、附則・別表の行の作り方（SPEC-EGOV-CLI-BULK-DOWNLOAD-012・027）
- 検索用の文字のそろえ方（013）と、同じ中身の法令を書き換えない規則（014・031）
- DB のスキーマとその版（3）。0.21.0 の DB は 0.21.1 でそのまま開ける
- `get_law`・`get_law_range`・`verify_citations` など、e-Gov 法令 API から条文を取るツールの応答（下の「この差分の外で見つけたこと」1）
- `search_fulltext` の探し方と応答の形。変わるのは DB に入っている字だけ

## 互換性（0.21.1 の CHANGELOG に書くもの）

| 場面 | 0.21.0 | 0.21.1 |
| --- | --- | --- |
| 刑法 62 条の `articles.body_raw`（1 行目） | `ほう幇正犯を助した者は、従犯とする。` | `正犯を幇助した者は、従犯とする。` |
| 刑法 62 条の `articles.caption` | `ほう幇（助）` | `（幇助）` |
| 0.21.0 で作った DB を 0.21.1 で使う | — | そのまま開けるが、条文は崩れたまま。直すには `--bulk-download-everything` を 1 回やり直す。`--sync` は差分の zip に入っている法令しか入れ直さないので、全体は直らない |

## 実装 PR で直す文書

| # | 場所 | 直すこと |
| --- | --- | --- |
| 1 | CHANGELOG 0.21.1 | `Fixed` に #124。上の「互換性」の表と、`--bulk-download-everything` のやり直しが要ること |
| 2 | README の一括ダウンロードの節 | 0.21.0 以前に作った DB は `--bulk-download-everything` をやり直す、を 1 文 |
| 3 | `src/services/bulk/ingester.ts` の `INGEST_VERSION` の JSDoc | `- 3: v0.21.1（振り仮名を捨て、文の途中の要素の字を元の位置に置く。#124）` |
| 4 | `src/services/bulk/xml-parser.ts` の冒頭のコメント | 「設計判断」に、振り仮名を捨てることと、文の途中の要素の扱いを足す |

## 実装の変更

- `src/services/bulk/xml-parser.ts` の `parseLawXml`: 文の途中の要素の位置を保つ。方法は Coder が選ぶ。Steward が試して 034 の例のとおりになった方法は、fast-xml-parser に渡す前の XML 文字列から `<Rt>…</Rt>` を除き、`<Ruby>`・`</Ruby>` の囲みを外すもの（下の「確かめた値」）。035 も同じ形（`Sup`・`Sub`・`Line` の囲みを外す）で満たせる見込み。`preserveOrder: true` に切り替える方法は、`walkArticles` などが読む木の形が全部変わる
- `src/services/bulk/ingester.ts`: `INGEST_VERSION` を 3 にする
- 受入テスト: `src/spec-tests/20261214-ruby-in-fulltext/cli_bulk_download.test.ts` に、034（`parseLawXml` の `caption`・`body_raw`・`chapter_path`・`law_title`、取り込んだ DB を `幇助` で引けること、`ほう` が入らないこと）と 035 を書く。既存の `xml-parser.test.ts`・`ingester.test.ts` の期待値は変えない（`INGEST_VERSION` の値そのものを期待しているテストがあれば、その値だけ 3 にする）

## 取り込みのとき（Publisher）

- ADDED の 034・035 を `specs/current/cli_bulk_download/spec.md` の「できること」の末尾に足す
- 差分の spec.md の冒頭に書いた、ID の無い節の変更（「関連する Issue」、「できないこと」の 1 行）を行う
- この差分のフォルダーを `specs/releases/v0.21.1/20261214-ruby-in-fulltext/` へ移し（`git mv`）、この proposal.md の「状態」を取り込み済みにする
- `Closes #124` は実装 PR の本文に書く

## 人が判断すること

1. **振り仮名を捨てる。** Issue の提案どおり。残す案（`幇（ほう）助` のように括弧で入れる）は、`幇助` で当たらないままになる。`body_raw` は「表示に使う原文」（013）だが、読みは e-Gov の画面でも字の上に小さく出る補助で、条文の字ではない。**勧める: `body_raw`・`body`・`caption` のどれからも捨てる**
2. **上付き・下付き・傍線も同じ差分で直す（035）。** 原因が同じで、直す場所も同じ。実在の法令でどの条が崩れているかは確かめていない（下の「確かめていない点」）。**勧める: 一緒に直す**
3. **版は 0.21.1（patch）。** Issue のラベルは enhancement だが、取り込んだ条文が XML と違う字の並びになる不具合。`INGEST_VERSION` を上げた 0.5.1（編の下の条を拾う修正）も patch だった。**勧める: 0.21.1**
4. **古い取り込みの DB を知らせる仕組みは足さない。** DB には `INGEST_VERSION` を単独で記録した列が無く（`content_hash` に混ぜているだけ）、`--status` や `search_fulltext` の応答で「0.21.0 以前の取り込み」と知らせるにはスキーマの変更が要る。**勧める: この差分では CHANGELOG と README に書くだけ。知らせる仕組みは別の Issue**
5. **承認日。** front matter の `approved` と `pr` を、shuji がマージの前に書く

## 確かめた値

| 何を | 結果 | いつ・どうやって | 使った仕様 ID |
| --- | --- | --- | --- |
| 刑法の XML の振り仮名 | `<Ruby>` が 25 か所。62 条は `正犯を<Ruby>幇<Rt>ほう</Rt></Ruby>助した者は、従犯とする。` | 2026-12-14 13:25 JST、e-Gov 法令 API v1（`/api/1/lawdata/明治四十年法律第四十五号`）の XML | 034 |
| v0.21.0 の `parseLawXml` の結果 | 21 条 `こう勾（未決留日数の本刑算入）`／`こう勾未決留の日数は…`、62 条 `ほう幇（助）`／`ほう幇正犯を助した者は…`、185 条 `と賭（博）`／`と賭博をした者は…か賭ただし、…供する物をけたにとどまる…`、239 条 `こん昏（酔強盗）`／`こん昏人を酔させて…`。Issue #124 の表と同じ | 同じ XML の `<Law>` を、main `1ccd010` の `dist/services/bulk/xml-parser.js` に渡した | 034 |
| `<Rt>…</Rt>` を除き `<Ruby>` の囲みを外してから渡した結果 | 21 条 `（未決勾留日数の本刑算入）`／`未決勾留の日数は…`、62 条 `（幇助）`／`正犯を幇助した者は…`、185 条 `（賭博）`／`賭博をした者は…ただし、…供する物を賭けたにとどまる…`、239 条 `（昏酔強盗）`／`人を昏酔させて…` | 同上。XML 文字列に `replace(/<Rt>[^<]*<\/Rt>/g, '')` と `replace(/<\/?Ruby>/g, '')` をかけた | 034 |
| fast-xml-parser が文の途中の要素をどう返すか | `<S>面積は十<Sup>2</Sup>メートルで<Sub>a</Sub>とし<Line Style="solid">傍線</Line>とする</S>` が `{"Sup":"2","Sub":"a","Line":{"#text":"傍線","@_Style":"solid"},"#text":"面積は十メートルでとしとする"}` | 2026-12-14 JST、xml-parser.ts と同じ設定の `XMLParser` に作った XML を渡した | 035 |
| 次の仕様 ID | `SPEC-EGOV-CLI-BULK-DOWNLOAD-034` | 2026-12-14 JST、`npx spec-ids next cli_bulk_download` | 034・035 |

## 確かめていない点

- 一括ダウンロードの zip の XML 全体で、`Ruby` が何法令・何か所にあるか。Steward は刑法 1 本だけを見た。民法の例（30・93・101・222・723・730 条）は Issue #124 の報告による
- 実在の法令で、文の途中に `Sup`・`Sub`・`Line` を持つ条があるか、どれだけあるか
- `Rt` の中に別の要素が入った XML があるか（上の `replace` は `Rt` の中が字だけの場合にしか効かない）
- 文の途中に入るほかの要素（`QuoteStruct`・`ArithFormula` など）の位置。この差分では扱わない

## この差分の外で見つけたこと

1. **`get_law` は振り仮名を字の後ろにそのまま入れて返す。** Issue #124 の「参考」によると、刑法 62 条が `正犯を幇ほう助した者` になる。`src/services/law-tree.ts` の `extractText` が子の字を順に全部つなぐため。位置は合っているが読みが混ざるので、`get_law` で取った文を `search_fulltext` や `verify_citations` に渡すと合わないおそれがある（`verify_citations` での照合は確かめていない）。直すなら `get_law`・`get_law_range`・`verify_citations` の仕様の差分になるので、別の Issue にする
2. **文より大きい単位でも、種類の違う要素の並びは保たれない。** 同じ理由で、たとえば項の中の号（`Item`）と表（`TableStruct`）は、XML の並びではなく要素の種類ごとにまとまる。語が途中で切れることは無いので、この差分では扱わない
