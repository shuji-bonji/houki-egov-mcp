/**
 * 差分 20261214-ruby-in-fulltext の受入テスト: cli_bulk_download（ルビ・上付き・下付き・傍線・数式の取り込み）
 *
 * 期待値の正本は specs/changes/20261214-ruby-in-fulltext/specs/cli_bulk_download/spec.md。
 * XML の断片は、spec.md の例に書いた e-Gov の XML（2026-12-14 JST に確かめたもの）から写した。
 * e-Gov には問い合わせない。
 */

import { createHash } from 'node:crypto';
import type DatabaseT from 'better-sqlite3';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '../../db/index.js';
import { initSchema } from '../../db/schema.js';
import { contentHashOf, ingestZip } from '../../services/bulk/ingester.js';
import { type ParsedArticle, parseLawXml } from '../../services/bulk/xml-parser.js';
import { createMemoryZip } from '../../services/bulk/zip-reader.js';

const BOM = '﻿';
const CRLF = '\r\n';
const CSV_HEADER =
  '法令種別,法令番号,法令名,法令名読み,旧法令名,公布日,改正法令名,改正法令番号,改正法令公布日,施行日,施行日備考,法令ID,本文URL,未施行';
const CSV_KEIHO =
  '法律,明治四十年法律第四十五号,刑法,けいほう,,明治四十年四月二十四日,,,,令和七年六月一日,,140AC0000000045,https://laws.e-gov.go.jp/law/140AC0000000045/20250601_000000000000000,';
const REV_KEIHO = '140AC0000000045_20250601_000000000000000';

/** 条を 1 つ作る。sentences は 1 つの項の中の文（Sentence の中身）の並び */
function article(num: string, caption: string | null, sentences: string[]): string {
  const captionXml = caption === null ? '' : `<ArticleCaption>${caption}</ArticleCaption>`;
  const sentenceXml = sentences
    .map((s, i) => `<Sentence Num="${i + 1}" WritingMode="vertical">${s}</Sentence>`)
    .join('');
  return `<Article Num="${num}">${captionXml}<ArticleTitle>第${num}条</ArticleTitle><Paragraph Num="1"><ParagraphNum/><ParagraphSentence>${sentenceXml}</ParagraphSentence></Paragraph></Article>`;
}

/** 法令の XML を作る */
function lawXml(args: {
  title?: string;
  enact?: string;
  chapterTitle?: string;
  articles: string[];
}): string {
  const enactXml = args.enact === undefined ? '' : `<EnactStatement>${args.enact}</EnactStatement>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Law Era="Meiji" Year="40" Num="045" LawType="Act" Lang="ja" PromulgateMonth="04" PromulgateDay="24">
  <LawNum>明治四十年法律第四十五号</LawNum>
  <LawBody>
    <LawTitle Kana="けいほう" Abbrev="">${args.title ?? '刑法'}</LawTitle>
    ${enactXml}
    <MainProvision>
      <Chapter Num="1">
        <ChapterTitle>${args.chapterTitle ?? '第一章　総則'}</ChapterTitle>
        ${args.articles.join('\n        ')}
      </Chapter>
    </MainProvision>
  </LawBody>
</Law>`;
}

/** 1 つの文だけを持つ条を取り込んだときの body_raw */
function bodyOf(sentence: string): string {
  return parseLawXml(lawXml({ articles: [article('1', null, [sentence])] })).articles[0].body_raw;
}

/** spec.md の 034 の刑法の例（62 条・21 条・185 条） */
const XML_KEIHO = lawXml({
  articles: [
    article('21', '（未決<Ruby>勾<Rt>こう</Rt></Ruby>留日数の本刑算入）', [
      '未決<Ruby>勾<Rt>こう</Rt></Ruby>留の日数は、その全部又は一部を本刑に算入することができる。',
    ]),
    article('62', '（<Ruby>幇<Rt>ほう</Rt></Ruby>助）', [
      '正犯を<Ruby>幇<Rt>ほう</Rt></Ruby>助した者は、従犯とする。',
    ]),
    article('185', '（<Ruby>賭<Rt>と</Rt></Ruby>博）', [
      '<Ruby>賭<Rt>と</Rt></Ruby>博をした者は、五十万円以下の罰金又は科料に処する。',
      'ただし、一時の娯楽に供する物を<Ruby>賭<Rt>か</Rt></Ruby>けたにとどまるときは、この限りでない。',
    ]),
  ],
});

function find(articles: ParsedArticle[], num: string): ParsedArticle {
  const a = articles.find((x) => x.article_num === num);
  if (!a) throw new Error(`条 ${num} が無い`);
  return a;
}

describe('cli_bulk_download のルビの取り込み（差分 20261214-ruby-in-fulltext）', () => {
  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 刑法 62 条は、読みを取り込まず、字を元の位置に置く', () => {
    const a = find(parseLawXml(XML_KEIHO).articles, '62');
    expect(a.caption).toBe('（幇助）');
    expect(a.body_raw).toBe('正犯を幇助した者は、従犯とする。');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 刑法 21 条は、見出しと本文の両方で字を元の位置に置く', () => {
    const a = find(parseLawXml(XML_KEIHO).articles, '21');
    expect(a.caption).toBe('（未決勾留日数の本刑算入）');
    expect(a.body_raw).toBe('未決勾留の日数は、その全部又は一部を本刑に算入することができる。');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 刑法 185 条は、1 つの項にルビが 2 つあっても、それぞれ元の位置に置く', () => {
    const a = find(parseLawXml(XML_KEIHO).articles, '185');
    expect(a.caption).toBe('（賭博）');
    expect(a.body_raw).toBe(
      '賭博をした者は、五十万円以下の罰金又は科料に処する。ただし、一時の娯楽に供する物を賭けたにとどまるときは、この限りでない。'
    );
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 編章節の見出しの並び・法令名・制定文にも同じ規則を使う', () => {
    const parsed = parseLawXml(
      lawXml({
        title: '激<Ruby>甚<Rt>じん</Rt></Ruby>災害に対処するための特別の財政援助等に関する法律',
        enact:
          '<Ruby>と<Rt>ヽ</Rt></Ruby>畜場法（昭和二十八年法律第百十四号）第三条第二項の規定に基き、<Ruby>と<Rt>ヽ</Rt></Ruby>畜場法施行規則を次のように定める。',
        chapterTitle: '第七章　<Ruby>瑕疵<Rt>かし</Rt></Ruby>担保責任',
        articles: [article('1', null, ['この法律は、公布の日から施行する。'])],
      })
    );
    expect(parsed.law_title).toBe('激甚災害に対処するための特別の財政援助等に関する法律');
    expect(parsed.enact_statement).toBe(
      'と畜場法（昭和二十八年法律第百十四号）第三条第二項の規定に基き、と畜場法施行規則を次のように定める。'
    );
    expect(parsed.articles[0].chapter_path).toBe('第七章　瑕疵担保責任');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 傍点（ヽ）の Rt は取り込まない', () => {
    expect(bodyOf('<Ruby>と<Rt>ヽ</Rt></Ruby>畜場法')).toBe('と畜場法');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 1 つの Ruby に傍点の Rt が 2 つあっても、字だけを元の位置に置く', () => {
    expect(bodyOf('<Ruby>し<Rt>ヽ</Rt>よ<Rt>ヽ</Rt></Ruby>う油')).toBe('しよう油');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 傍点（・）の Rt は取り込まない', () => {
    expect(bodyOf('車<Ruby>わ<Rt>・</Rt></Ruby><Ruby>く<Rt>・</Rt></Ruby>及び車体')).toBe(
      '車わく及び車体'
    );
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 Rt の後ろにも字がある Ruby は、その字も元の位置に置く', () => {
    expect(bodyOf('<Ruby>砒<Rt>ひ</Rt>素</Ruby>及びその化合物')).toBe('砒素及びその化合物');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 肩付きの数字の Rt は、字のすぐ後ろに印を付けずに置く', () => {
    expect(
      bodyOf(
        'トリシクロ［三・三・<Ruby>一<Rt>三</Rt></Ruby>・<Ruby>一<Rt>七</Rt></Ruby>］デシ―一―イル'
      )
    ).toBe('トリシクロ［三・三・一三・一七］デシ―一―イル');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 「・」を含んでも数字のある Rt は、読みでも傍点でもないので字のすぐ後ろに置く', () => {
    expect(bodyOf('〔六・三・〇・<Ruby>〇<Rt>三・七</Rt></Ruby>〕ウンデカニウム')).toBe(
      '〔六・三・〇・〇三・七〕ウンデカニウム'
    );
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 字の上の線の Rt は、字のすぐ後ろに置く', () => {
    expect(bodyOf('Ｒｓ＝ｒｓ／<Ruby>ｒ<Rt>―</Rt></Ruby>ｓ')).toBe('Ｒｓ＝ｒｓ／ｒ―ｓ');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 空の Rt は取り込まない', () => {
    expect(bodyOf('正犯を<Ruby>幇<Rt></Rt></Ruby>助した者')).toBe('正犯を幇助した者');
  });

  describe('取り込んだ DB', () => {
    let db: DatabaseT.Database;

    beforeEach(async () => {
      db = new Database(':memory:');
      initSchema(db);
      const zip = createMemoryZip([
        {
          path: 'all_law_list.csv',
          content: `${BOM}${[CSV_HEADER, CSV_KEIHO].join(CRLF)}${CRLF}`,
        },
        { path: `${REV_KEIHO}/${REV_KEIHO}.xml`, content: XML_KEIHO },
      ]);
      await ingestZip({ db, zip, nowIso: '2026-12-14T04:00:00.000Z' });
    });

    afterEach(() => {
      closeDb(db);
    });

    it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 ルビの付く字を含む語（幇助した）で、全文検索の索引から条を引ける', () => {
      const rows = db
        .prepare(
          `SELECT a.article_num FROM articles_fts f JOIN articles a ON a.rowid = f.rowid
           WHERE articles_fts MATCH '"幇助した"'`
        )
        .all() as Array<{ article_num: string }>;
      expect(rows.map((r) => r.article_num)).toEqual(['62']);
    });

    it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 読みは、見出し・原文・検索用の本文のどこにも入らない', () => {
      const row = db
        .prepare('SELECT caption, body, body_raw FROM articles WHERE article_num = ?')
        .get('62') as { caption: string; body: string; body_raw: string };
      expect(row.caption).toBe('（幇助）');
      expect(row.body_raw).toBe('正犯を幇助した者は、従犯とする。');
      expect(row.body).not.toContain('ほう');
      expect(row.body).toContain('幇助');
    });
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-034 SPEC-EGOV-CLI-BULK-DOWNLOAD-014 v0.21.0 までの取り込みとは content_hash が変わり、やり直すと全件を入れ直す', () => {
    const xml = Buffer.from(XML_KEIHO);
    const hashOfV0210 = createHash('sha256').update(xml).update('\n#ingest_v2').digest('hex');
    expect(contentHashOf(xml)).not.toBe(hashOfV0210);
  });
});

describe('cli_bulk_download の上付き・下付き・傍線・数式の取り込み（差分 20261214-ruby-in-fulltext）', () => {
  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-035 上付き・下付き・傍線の字を、印を付けずに元の位置に置く', () => {
    expect(
      bodyOf('面積は十<Sup>2</Sup>メートルで<Sub>a</Sub>とし<Line Style="solid">傍線</Line>とする')
    ).toBe('面積は十2メートルでaとし傍線とする');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-035 文の途中の下付きが 2 つあっても、それぞれ元の位置に置く', () => {
    expect(
      bodyOf('Ｐ<Sub>１</Sub>点はＡの垂直上方の点で、Ｐ<Sub>２</Sub>点はＢの垂直上方の点で、')
    ).toBe('Ｐ１点はＡの垂直上方の点で、Ｐ２点はＢの垂直上方の点で、');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-035 文の途中の数式は、中の上付きの字も含めて元の位置に置く', () => {
    expect(
      bodyOf('「ｋＨｚ」とは、キロ（<ArithFormula>１０<Sup>３</Sup></ArithFormula>）ヘルツをいう。')
    ).toBe('「ｋＨｚ」とは、キロ（１０３）ヘルツをいう。');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-035 字だけの数式を、文の中の元の位置に置く', () => {
    expect(
      bodyOf(
        'モード<ArithFormula>Ａ／Ｃ／Ｓ</ArithFormula>一括の質問信号等の送信回数は、毎秒二五〇回以下'
      )
    ).toBe('モードＡ／Ｃ／Ｓ一括の質問信号等の送信回数は、毎秒二五〇回以下');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-035 数式の前後の空白と改行は入れない', () => {
    expect(bodyOf('値が<ArithFormula>\n            ａ＋ｂ\n          </ArithFormula>以下')).toBe(
      '値がａ＋ｂ以下'
    );
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-035 数式の中の図は字にしない', () => {
    expect(
      bodyOf(
        'Ａ＋Ｂ×<ArithFormula>\n            <Fig src="./pict/H08F04301000027-001.jpg"/>\n          </ArithFormula>－Ｃ'
      )
    ).toBe('Ａ＋Ｂ×－Ｃ');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-035 号の番号の欄の下付きの字も、元の位置に置く', () => {
    const xml = lawXml({
      articles: [
        `<Article Num="1"><ArticleTitle>第一条</ArticleTitle><Paragraph Num="1"><ParagraphNum/><ParagraphSentence><Sentence>次の記号による。</Sentence></ParagraphSentence><Item Num="1"><ItemTitle>Ｘ<Sub>１</Sub></ItemTitle><ItemSentence><Sentence>第一の値</Sentence></ItemSentence></Item></Paragraph></Article>`,
      ],
    });
    expect(parseLawXml(xml).articles[0].body_raw).toContain('Ｘ１第一の値');
  });

  it('SPEC-EGOV-CLI-BULK-DOWNLOAD-035 見出しの上付きの字も、元の位置に置く', () => {
    const xml = lawXml({
      articles: [article('1', '（十<Sup>３</Sup>ヘルツの扱い）', ['別に定める。'])],
    });
    expect(parseLawXml(xml).articles[0].caption).toBe('（十３ヘルツの扱い）');
  });
});
