---
approved: 2026-12-14
pr: 130
implementation: none
targets: [common_law_text, list_attachments, get_attachment]
---

# 変更: `common_law_text` の 001 に、添付の置き場所と、参照の読み取りで直った範囲を書く（egov #127 の続き）

- 対象: `specs/current/common_law_text/spec.md` の SPEC-EGOV-COMMON-LAW-TEXT-001、`list_attachments`・`get_attachment` の spec.md の「できないこと」
- 状態: 取り込み済み。仕様 PR の中で `specs/current/` に反映し、受入テストと CHANGELOG を足した PR の最終コミットで `specs/releases/v0.21.2/` へ移した
- 起こした日: 2026-12-14（JST）
- 起こした役: Spec Steward
- 対象 Issue: houki-egov-mcp #127（v0.21.2 で対応済み）。`specs/releases/v0.21.2/20261214-api-text-ruby/proposal.md` の「確かめていない点」の 2 つを確かめた結果を、仕様に書き足す
- 前提: main（`22a7bcd`、v0.21.2）から切った。`specs/changes/` にほかの差分は無い
- 版: 上げない。v0.21.2 の動きを書き足すだけで、コードは変えない

## なぜ変えるか

v0.21.2 の差分（`20261214-api-text-ruby`）は、2 つの点を確かめないまま承認された。確かめたところ、どちらも v0.21.2 で規則どおりに動いていたが、001 の文に載っていなかった。

1. **添付の置き場所。** `list_attachments`・`get_attachment` の `location.title`・`location.related_article` も、001 と同じ経路で文字列になる。001 の「この規則を使う応答」の表に載っていなかった
2. **参照の読み取り。** v0.21.1 までの `get_article_references` は、法令名にルビのある法令への参照を、同じ法令の中の参照として誤って返していた。v0.21.2 で直ったが、001 は「読み取る元の文に同じ規則を使う」と書くだけで、何が直ったかを書いていなかった

## 変わる振る舞い

無い。v0.21.2 の動きのまま。

## 変わる仕様 ID

| 種類     | 仕様 ID                       |
| -------- | ----------------------------- |
| ADDED    | なし                          |
| MODIFIED | SPEC-EGOV-COMMON-LAW-TEXT-001 |
| REMOVED  | なし                          |

## 何を変えるか

- 001 の「この規則を使う応答」の表に、`list_attachments`・`get_attachment` の行を足す
- 同じ表の `get_article_references`・`get_related_laws` の行から `get_related_laws` を外す。`get_related_laws` は法令名から候補を作り、条の本文を文字列にしない（下の「確かめた値」）
- 001 の例の表に、`list_attachments` と `get_article_references` の行を足す
- 001 の末尾の「v0.21.1 までは」の段落に、`get_article_references` が誤って返していた形と範囲を足す
- `list_attachments`・`get_attachment` の「できないこと」に 1 行ずつ足す

## 実装 PR で行うこと

仕様 PR のマージの後、実装 PR（`docs/20261214-v0.21.2-followup`）で次を行う。

- 受入テスト: `src/spec-tests/20261214-law-text-attachments/common_law_text.test.ts` に、001 の足した行（`list_attachments` の `location`、`get_article_references` の法令名にルビのある参照）を書く。実装は変えない
- CHANGELOG 0.21.2 の `Fixed` に、`get_article_references` と添付の置き場所を書き足す
- この差分のフォルダーを `specs/releases/v0.21.2/20261214-law-text-attachments/` へ移す（実装を出したタグが v0.21.2 のため）

## 人が判断すること

1. **`get_related_laws` を表から外す。** v0.21.2 の差分では、参照を読み取るツールとして `get_article_references` と並べて書いた。条の本文を読まないので、001 の規則が効く場所が無い。**勧める: 外す**
2. **CHANGELOG の 0.21.2 を書き足す。** 公開済みの版の記述を直すことになる。npm のパッケージには入らず、GitHub の表示だけが変わる。**勧める: 書き足す（直った範囲が利用者に伝わる）**
3. **承認日。** front matter の `approved` と `pr` を、shuji がマージの前に書く

## 確かめた値

| 何を | 結果 | いつ・どうやって |
| --- | --- | --- |
| 添付の置き場所を作る経路 | `src/services/law-tree.ts` の `locateFigure()` が、題・関係条文・条の見出しを `extractText()` で作る。`get_law_file` には木から字を作る箇所が無い | main `22a7bcd` のコードを読んだ |
| `list_attachments` の応答 | `{ law_name: "泡消火薬剤の技術上の規格を定める省令" }` の `attachments[0].location` が `{ tag: "AppdxFig", title: "別図第１", related_article: "標準発泡ノズル（第１２条関係）" }`。XML は `標準発<Ruby>泡<Rt>ぽう</Rt></Ruby>ノズル（第１２条関係）` | 2026-12-14 16:04 JST、Cowork から houki-egov-dev（0.21.2）を呼んだ |
| dev のサーバーの版 | `get_law` の刑法 62 条が `（幇助）`、`get_toc` に `truncated_by` がある。0.21.2 の build | 2026-12-14 16:03 JST、houki-egov-dev |
| 参照の読み取りが変わる段落 | 本則の条のうちルビの読みを持つ 7,030 段落（版の重複を含む）で、結果が同じ 6,916、違う 114（版の重複を除くと 84 段落、80 法令）。114 件とも、`internal` が消えて `external`（`resolved: true`）になった。`internal` 232 件が消え、`external` 124 件が増えた。悪くなった段落は 0 | 2026-12-14 16:02 JST。e-Gov の全件の zip（同日取得）から、読みを入れた文と入れない文を作り、main `22a7bcd` の `dist/services/reference-extractor.js` の `extractReferences()` に渡して比べた。文は `Sentence` ごとに改行でつないだ（`collectSentenceText` と同じ）。法令番号の解決は zip の法令番号と法令名の表で代用し、名前だけで照合する法令は略称辞書の houki-egov の分を使った |
| 違いが出た参照先 | 激甚災害に対処するための特別の財政援助等に関する法律 58、同施行令 50、へき地教育振興法 9、日本国と大韓民国との間の両国に隣接する大陸棚の南部の共同開発に関する協定の実施に伴う石油及び可燃性天然ガス資源の開発に関する特別措置法 4、へき地教育振興法施行規則 2、と畜場法 1 | 同上 |
| 読みを入れた文での結果（例） | 防災庁設置法 4 条 2 項の `激甚じん災害に…法律（昭和三十七年法律第百五十号）第二条第一項` から、`{ kind: "internal", raw: "第百五十号", item: "150" }` と `{ kind: "internal", raw: "第二条第一項", article: "2", paragraph: 1 }` | 同上 |
| v0.21.2 の応答（同じ条） | `{ kind: "external", raw: "激甚災害に対処するための特別の財政援助等に関する法律（昭和三十七年法律第百五十号）第二条第一項", law_id: "337AC0000000150", article: "2", paragraph: 1, resolved: true }` | 2026-12-14 16:03 JST、houki-egov-dev（0.21.2）の `get_article_references { law_name: "防災庁設置法", article: "4", paragraph: 2 }` |
| `get_related_laws` が条の本文を読むか | 読まない。法令名から施行令・施行規則の候補を作る | main `22a7bcd` の `src/services/law-relations.ts` と `law-service.ts` の `collectSentenceText` の呼び出し元を読んだ |

## 確かめていない点

- v0.21.1 以前のサーバーを実際に呼んだ結果。上の「読みを入れた文での結果」は、読みを入れた文を実際の抽出の関数に渡した再現で、古い版のサーバーの応答そのものではない
- 附則の条。`get_article_references` は本則の条だけを対象にするので、比べていない
- `get_attachment` の応答。`list_attachments` と同じ `location` を返す経路であることをコードで確かめただけで、呼んではいない
