---
approved: 2026-12-14
pr: 128
implementation: required
targets: [common_law_text, get_law, get_law_range, get_toc, verify_citations, get_article_references]
---

# 変更: e-Gov 法令 API から取った条文で、読みと傍点のルビを返さない（egov #127）

- 対象: 新しく作る `specs/current/common_law_text/spec.md`（`kind: common`）と、そこを指す 5 つのツールの spec.md
- 実装の変更の補足: 下の「実装の変更」
- 状態: 取り込み済み（v0.21.2）
- 起こした日: 2026-12-14（JST）
- 起こした役: Spec Steward
- 対象 Issue: houki-egov-mcp #127（`get_law`・`get_law_range`・`get_toc` が、ルビの読みを字のすぐ後ろに入れて返す）
- 前提: main（`3fce04f`、v0.21.1）から切った。`specs/changes/` にほかの差分は無い
- 版: 0.21.2（patch）。DB のスキーマの版（3）と `INGEST_VERSION`（3）は変えない。DB の入れ直しは要らない

## なぜ変えるか

e-Gov 法令 API から条文を取るツールは、ルビの読みを、振られている字のすぐ後ろにそのまま入れて返す（刑法 62 条が `正犯を幇ほう助した者は、従犯とする。`）。v0.21.1（#124）で一括ダウンロードの取り込みを直したので、同じ条が `search_fulltext` では `幇助`、`get_law` では `幇ほう助` になり、同じ MCP の 2 つのツールが違う字を返している。`get_law` の文を回答に引用すると読みが混ざり、その文を `search_fulltext` の語にすると当たらない。

## 今の動き（v0.21.1）

- e-Gov 法令 API v2 の木では、ルビは `{ tag: "Ruby", children: ["幇", { tag: "Rt", children: ["ほう"] }] }` の形で届く（下の「確かめた値」）
- `src/services/law-tree.ts` の `extractText()` は、ノードの子の字を順に全部つなぐので、`Rt` の中身が字の後ろに続く
- `extractText()` を通る場所は、条・項・号の文と見出し（`src/formatters/markdown.ts`）、目次の見出し・条の見出し・附則の見出し・法令名（`law-tree.ts`）、参照と委任を読み取るための文（`law-service.ts` の `collectSentenceText`）
- 上付き・下付き・数式の字は、木の並びのまま返っている（XML の位置と同じ）
- `get_law` の `format: "json"` の `data.node` は、e-Gov の木をそのまま返す

## 変えた後の動き

Issue の案 A を採る（shuji の決定、2026-12-14 JST）。規則は v0.21.1 の取り込み（SPEC-EGOV-CLI-BULK-DOWNLOAD-034）と同じにする。

1. **読みと傍点の `Rt` は返さない（001）。** `Rt` の中身がひらがな・カタカナ・`ー`・`ヽ`・`・` だけ（空も含む）なら、文字列にするときに落とす。ルビの付く字は今の位置のまま
2. **それ以外の `Rt` は今のとおり字のすぐ後ろに置く（001）。** 化合物名の肩付きの数字など。上付きの字と同じ扱い
3. **e-Gov の木をそのまま返す応答は変えない（002）。** `get_law` の `format: "json"` の `data.node` には `Ruby` と `Rt` のノードが残る。読みが要る読み手はここで見られる
4. **規則は `common_law_text` の 1 か所に書き、5 つのツールの spec.md から指す**（shuji の決定、2026-12-14 JST）

## 変わる仕様 ID

| 種類     | 仕様 ID                                                         |
| -------- | --------------------------------------------------------------- |
| ADDED    | SPEC-EGOV-COMMON-LAW-TEXT-001・SPEC-EGOV-COMMON-LAW-TEXT-002 |
| MODIFIED | なし                                                            |
| REMOVED  | なし                                                            |

ADDED 2、MODIFIED 0、REMOVED 0。新しい dir は `common_law_text`。ID は `npx spec-ids next common_law_text` で取った（2026-12-14 JST。001 が返り、002 はその次）。5 つのツールの spec.md は、ID の無い「できないこと」に 1 行ずつ足すだけ（下の「取り込みのとき」）。

## 変わらない振る舞い

- 応答のフィールドの名前と形。変わるのは文字列の中の字だけ
- 上付き・下付き・数式の字の位置（今も木の並びのまま）
- `get_law` の `format: "json"` の `data.node`
- `search_fulltext`・`search_law` とローカル DB（v0.21.1 のまま。DB の入れ直しは要らない）
- `get_article_references`・`get_related_laws` の、参照と委任の読み取り方。読み取る元の文から読みが抜けるだけ（下の「人が判断すること」4）

## 互換性（0.21.2 の CHANGELOG に書くもの）

| 場面 | 0.21.1 | 0.21.2 |
| --- | --- | --- |
| `get_law { law_name: "刑法", article: "62" }` の `markdown` | `（幇ほう助）`、`正犯を幇ほう助した者は、従犯とする。` | `（幇助）`、`正犯を幇助した者は、従犯とする。` |
| `get_law_range { law_name: "刑法", path: "Part1/Chapter11" }` の `articles[2].caption` | `（幇ほう助）` | `（幇助）` |
| `get_toc { law_name: "住宅の品質確保の促進等に関する法律" }` の `toc[6].title` | `第七章　瑕疵かし担保責任` | `第七章　瑕疵担保責任` |
| `verify_citations` の `results[].article.caption`（刑法 62 条） | `（幇ほう助）` | `（幇助）` |
| `get_law` の `format: "json"` の `data.node` | `Ruby` と `Rt` のノードがある | 同じ |

## 実装 PR で直す文書

| # | 場所 | 直すこと |
| --- | --- | --- |
| 1 | CHANGELOG 0.21.2 | `Fixed` に #127。上の「互換性」の表。DB の入れ直しが要らないこと |
| 2 | README の `get_law` の段落 | 読みと傍点のルビは返さないこと、読みは `format: "json"` の木で見られることを 1 文 |
| 3 | `src/services/law-tree.ts` の `extractText()` の JSDoc | 規則と仕様 ID |
| 4 | houki-research-skill `docs/NOTES.md` | houki-egov-mcp の v0.21.2 の節を足し、v0.21.1 の節の「`get_law`・`get_law_range`・`get_toc` は、v0.21.1 でもルビの読みを字のすぐ後ろに入れて返します」の行と対にする。`scripts/mcp-refs.config.json` と `mcp-snapshots/` を 0.21.2 に上げる。houki-research-skill のブランチで行う |
| 5 | houki-hub `scripts/reference-examples/houki-egov/ja/` | ルビのある条を使った呼び出し例があれば、実測で作り直す |

## 実装の変更

- `src/services/law-tree.ts` の `extractText()`: `Rt` のノードに来たとき、中身の字が読みと傍点だけなら空の文字列を返す。判定は `src/services/bulk/xml-parser.ts` の `READING_OR_EMPHASIS_RT` と同じ式にし、式は 1 か所に置いて両方から使う
- `extractText()` を通らずに木から字を集めている場所が無いかを確かめる（Steward が見た範囲では `markdown.ts`・`law-tree.ts`・`law-service.ts` の `collectSentenceText` の 3 つで、どれも `extractText()` を呼ぶ）
- 受入テスト: `src/spec-tests/20261214-api-text-ruby/common_law_text.test.ts` に、001（`get_law`・`get_law_range`・`get_toc`・`verify_citations` をツールの呼び出しで通し、e-Gov の応答は差し替える）と 002（`format: "json"` の `data.node` に `Rt` が残る）を書く。既存のテストの期待値は変えない

## 取り込みのとき（Publisher）

- `specs/current/common_law_text/spec.md` を新しく作る。front matter は `spec_id: EGOV`・`kind: common`・`introduced_by: 20261214-api-text-ruby`。本文は差分の spec.md の「新しく作る文書の本文」と ADDED の 2 件
- 次の 5 つの spec.md の「できないこと」の末尾に、それぞれ 1 行を足す（ID の無い節の変更）
  - `get_law`・`get_law_range`・`get_toc`: `ルビの読みと傍点を文字列で返すこと（SPEC-EGOV-COMMON-LAW-TEXT-001。読みは get_law の format: "json" の木で見る）`
  - `verify_citations`: `条の見出しにルビの読みと傍点を入れること（SPEC-EGOV-COMMON-LAW-TEXT-001）`
  - `get_article_references`: `参照と委任を読み取る文に、ルビの読みと傍点を含めること（SPEC-EGOV-COMMON-LAW-TEXT-001）`
- `AGENTS.md` の「仕様 ID」の、ツールでない単位の一覧に `common_law_text`（e-Gov 法令 API から取った条文の字の取り出し方）を足す
- この差分のフォルダーを `specs/releases/v0.21.2/20261214-api-text-ruby/` へ移し（`git mv`）、この proposal.md の「状態」を取り込み済みにする
- `Closes #127` は実装 PR の本文に書く

## 人が判断すること

1. **読みは捨てる（案 A）。** shuji の決定（2026-12-14 JST）。#124 の報告者の提案（「振り仮名の部分を除いて、字だけを本文に残す形」）と同じ
2. **規則は共通の 1 か所（`common_law_text`）に置く。** shuji の決定（2026-12-14 JST）。dir の名前は Steward の案で、`common_errors` と同じ `common_` の形にした
3. **版は 0.21.2（patch）。** 応答のフィールドは変えず、文字列の中の字が e-Gov の条文と合うようになる修正。同じ性質の v0.21.1（DB に入る字を直した）が patch だったので、それに揃える。minor にする理由になる「フィールドを足す」「LLM への案内を変える」はこの差分に無い。**勧める: 0.21.2**
   - **決定（shuji、2026-12-14 JST）: 0.21.2（patch）**
4. **`get_article_references`・`get_related_laws` の結果が変わりうる。** 参照を読み取る元の文から読みが抜けるので、法令名にルビのある法令（全件で 7 法令。激甚災害法など）への参照が、今は読み取れず、直した後は読み取れるようになる見込み。実際にそういう参照を持つ条では確かめていない（下の「確かめていない点」）。**勧める: この差分に含める（同じ `extractText()` を通るので、外すほうが手間がかかる）**
   - 2026-12-14 15:23 JST に 1 条で確かめた範囲では、今も参照は読み取れていた（下の「確かめた値」）。結果が変わる条があるかは分かっていない
5. **`cli_bulk_download` の 034 はそのまま残す。** 034 は取り込みの規則として `Rt` の扱いを自分で書いている。`common_law_text` の 001 に寄せて 034 から指す形にすると MODIFIED が 1 件増える。**勧める: この差分では触らず、001 の本文に「034 と同じ規則」と書く**
6. **承認日。** front matter の `approved` と `pr` を、shuji がマージの前に書く

## 確かめた値

| 何を | 結果 | いつ・どうやって | 使った仕様 ID |
| --- | --- | --- | --- |
| e-Gov 法令 API v2 の木でのルビの形 | 刑法 62 条 1 項の `Sentence` の `children` が `["正犯を", { tag: "Ruby", attr: {}, children: ["幇", { tag: "Rt", attr: {}, children: ["ほう"] }] }, "助した者は、従犯とする。"]` | 2026-12-14 15:12 JST、Cowork から houki-egov-dev の `get_law { law_name: "刑法", article: "62", paragraph: 1, format: "json" }` | 001・002 |
| `get_law` の `markdown` | `（幇ほう助）`、`正犯を幇ほう助した者は、従犯とする。` | 2026-12-14 13:29 JST、houki-egov-dev | 001 |
| `get_law_range` | `{ law_name: "刑法", path: "Part1/Chapter11" }` の `articles[2].caption` と `markdown` が `（幇ほう助）` | 2026-12-14 14:47 JST、houki-egov-dev | 001 |
| `get_toc` | `{ law_name: "住宅の品質確保の促進等に関する法律", depth: 1, suppl: "none" }` の `toc[6].title` と `markdown` が `第七章　瑕疵かし担保責任` | 2026-12-14 14:47 JST、houki-egov-dev | 001 |
| `verify_citations` | `{ citations: [{ law_name: "刑法", article: "62" }] }` の `results[0].article.caption` が `（幇ほう助）` | 2026-12-14 15:11 JST、houki-egov-dev | 001 |
| v0.21.1 の DB の字 | `search_fulltext` の `刑法 幇助した者` で 62 条が当たり、`caption` が `（幇助）`、`snippet` が `正犯を幇助した者は、従犯とする。` | 2026-12-14 14:42 JST、houki-egov-dev（DB は `last_full_dl_at: 2026-12-14T05:30:23Z`） | 001 |
| `Rt` の中身の内訳（全件の zip） | 25,419 個のうち、読み 21,205、傍点 4,095、それ以外 119（6 法令） | `specs/releases/v0.21.1/20261214-ruby-in-fulltext/proposal.md` の「確かめた値」 | 001 |
| 法令名（`meta.title` と `markdown` の見出し）にルビの読みが入るか | 入らない。`get_toc { law_name: "激甚災害に対処するための特別の財政援助等に関する法律", depth: 1, suppl: "none" }` の `meta.title` と `markdown` の 1 行目が `激甚災害に対処するための特別の財政援助等に関する法律`（XML の `LawTitle` は `激<Ruby>甚<Rt>じん</Rt></Ruby>災害に…`） | 2026-12-14 15:22 JST、houki-egov-dev | 001 |
| 読みでも傍点でもない `Rt` が API の木でどう届くか | XML と同じ位置で届く。`get_law { law_name: "化学物質の審査及び製造等の規制に関する法律施行令", article: "1", paragraph: 1, item: 13 }` の `markdown` が `十三 ドデカクロロペンタシクロ［五・三・〇・〇二・六・〇三・九・〇四・八］デカン（別名マイレックス。…）`（XML は `〇<Rt>二・六</Rt>`・`〇<Rt>三・九</Rt>`・`〇<Rt>四・八</Rt>`）。001 の後もこの字のまま | 2026-12-14 15:23 JST、houki-egov-dev | 001 |
| 法令名にルビのある法令への参照の読み取り | `get_article_references { law_name: "激甚災害に対処するための特別の財政援助等に関する法律施行令", article: "1" }` は、`法第二条第一項` などの 3 件を `law_name: "激甚災害に対処するための特別の財政援助等に関する法律"`・`law_id: "337AC0000000150"`・`resolved: true` で返した。この条では、今も読み取れている | 2026-12-14 15:23 JST、houki-egov-dev | 001 |
| 次の仕様 ID | `SPEC-EGOV-COMMON-LAW-TEXT-001` | 2026-12-14 JST、`npx spec-ids next common_law_text`（spec-ids 0.4.0） | 001・002 |

## 確かめていない点

- houki-egov-dev で動いている houki-egov-mcp の版。2026-12-14 15:22 JST の `get_toc` の応答にも `truncated_by` が無かったので、0.21.0 より前の build を読み込んだままのプロセスが動いている（`npm run build` の後にサーバーを起動し直していない）。上の実測は、`extractText()` が変わっていない範囲では main `3fce04f` と同じ結果になる（コードを読んで確かめた）
- `get_article_references`・`get_related_laws` で、読みを除くと結果が変わる条があるか。1 条（激甚災害法施行令 1 条）では今も読み取れていた
- `get_attachment`・`list_attachments`・`get_law_file` が返す題に、ルビを通る経路があるか

## この差分の外で見つけたこと

- `extractText()` は、ほかの入れ子の要素（`Sup`・`Sub`・`Line`・`ArithFormula`）の字も印なしでつなぐ。取り込みの 035 と同じ結果なので、この差分では規則として書かない。書くなら `common_law_text` に ID を足す
