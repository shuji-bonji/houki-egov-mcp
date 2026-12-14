# 差分: common_law_text（20261214-api-text-ruby）

`specs/current/common_law_text/spec.md` を新しく作る差分です。

- front matter: `spec_id: EGOV`・`kind: common`・`introduced_by: 20261214-api-text-ruby`
- `ADDED` の `### SPEC-…` を「できること」に置く
- 「新しく作る文書の本文」の節を、見出しから「できること」の前までの本文にする

## 新しく作る文書の本文

# 機能: common_law_text（e-Gov 法令 API から取った条文を文字列にするときの字の扱い）

- 版: current
- 関連する Issue: houki-egov-mcp #127（0.21.2）

この文書は、e-Gov 法令 API から取った条文を、応答の文字列（Markdown、見出し、題）にするときの字の扱いを書きます。複数のツールに共通する規則で、それぞれのツールの spec.md からここを指します。どう実装しているか（関数名）は書きません。ローカル DB に取り込むときの字の扱いは `cli_bulk_download`（SPEC-EGOV-CLI-BULK-DOWNLOAD-034・035）にあります。

### アクター

- 利用者: MCP クライアント（LLM エージェント）。`get_law`・`get_law_range`・`get_toc`・`verify_citations`・`get_article_references`・`get_related_laws` の応答を読む

### できないこと

- ルビの読みと傍点を、文字列の応答で返すこと（読みは `get_law` の `format: "json"` の木で見る。SPEC-EGOV-COMMON-LAW-TEXT-002）
- 上付き・下付きの字、読みでも傍点でもないルビの字を、本体の字と見分ける印を付けること

## ADDED

### SPEC-EGOV-COMMON-LAW-TEXT-001 読みと傍点のルビは文字列に入れず、ルビの付く字は元の位置のまま返す

e-Gov 法令 API から取った条文にルビ（`Ruby` の中の `Rt`）があるとき、条文を文字列にして返す応答では、`Rt` の中身を次の 2 つに分けて扱う。ルビの付く字（`Ruby` の中の、`Rt` の外の字）は、どちらのときも元の位置のまま返す。

- **読みと傍点は入れない。** `Rt` の中身が、ひらがな（`ぁ`〜`ゖ`）・カタカナ（`ァ`〜`ヺ`）・長音（`ー`）・`ヽ`・`・` だけでできているとき。空の `Rt` も入れない
- **それ以外は、振られている字のすぐ後ろに、印を付けずに置く。** `Rt` の中身に上の字以外が 1 つでもあるとき（化合物名の肩付きの数字、字の上の線など）

分け方は、ローカル DB に取り込むときの規則（SPEC-EGOV-CLI-BULK-DOWNLOAD-034）と同じで、同じ条は `search_fulltext` の `caption`・`snippet` と同じ字になる。

この規則を使う応答は次のとおり。

| ツール | 応答の場所 |
| --- | --- |
| `get_law` | `markdown`（法令名の見出し・条の見出し・条文、目次） |
| `get_law_range` | `markdown`、`articles[].caption`、`range.titles` |
| `get_toc` | `markdown`、`toc[].title`（下の階層も）、`suppl_provisions[]` の見出しと条の見出し |
| `verify_citations` | `results[].article.caption` |
| `get_article_references`・`get_related_laws` | 参照と委任を読み取る元の文（読みと傍点を除いた文から読み取る） |

例: e-Gov 法令 API の応答と、返す文字列（2026-12-14 JST に確かめた応答の形）。

| 呼び出し | e-Gov の木 | 返す文字列 |
| --- | --- | --- |
| `get_law { law_name: "刑法", article: "62" }` | 見出し `（<Ruby>幇<Rt>ほう</Rt></Ruby>助）`、文 `["正犯を", { tag: "Ruby", children: ["幇", { tag: "Rt", children: ["ほう"] }] }, "助した者は、従犯とする。"]` | `markdown` に `（幇助）` と `正犯を幇助した者は、従犯とする。` |
| `get_law_range { law_name: "刑法", path: "Part1/Chapter11" }` | 同じ | `articles[2].caption` が `（幇助）` |
| `get_toc { law_name: "住宅の品質確保の促進等に関する法律", depth: 1 }` | `第七章　<Ruby>瑕疵<Rt>かし</Rt></Ruby>担保責任` | `toc[6].title` が `第七章　瑕疵担保責任` |
| `verify_citations { citations: [{ law_name: "刑法", article: "62" }] }` | 同じ | `results[0].article.caption` が `（幇助）` |

例: `Rt` の中身ごとの扱い。

| e-Gov の木（XML の形で書いたもの） | 返す文字列 |
| --- | --- |
| `<Ruby>と<Rt>ヽ</Rt></Ruby>畜場法` | `と畜場法` |
| `<Ruby>砒<Rt>ひ</Rt>素</Ruby>` | `砒素` |
| `トリシクロ［三・三・<Ruby>一<Rt>三</Rt></Ruby>・<Ruby>一<Rt>七</Rt></Ruby>］デシ` | `トリシクロ［三・三・一三・一七］デシ` |

v0.21.1 までは、`Rt` の中身をすべて字のすぐ後ろに入れていた（`（幇ほう助）`、`正犯を幇ほう助した者は、従犯とする。`、`第七章　瑕疵かし担保責任`。#127）。

### SPEC-EGOV-COMMON-LAW-TEXT-002 e-Gov の木をそのまま返す応答には、ルビの読みが残る

`get_law` の `format` が `json` のとき、`data.node` は e-Gov 法令 API の木をそのまま返し、`Ruby` と `Rt` のノードを取り除かない。読みと傍点は、この応答で見られる。

例: `get_law { law_name: "刑法", article: "62", paragraph: 1, format: "json" }` の `data.node` の中の `Sentence` の `children` は、`["正犯を", { tag: "Ruby", attr: {}, children: ["幇", { tag: "Rt", attr: {}, children: ["ほう"] }] }, "助した者は、従犯とする。"]`（2026-12-14 15:12 JST に確かめた）。
