/**
 * MCP Tool Definitions
 *
 * inputSchema は `as const` で書き、引数の型は `ArgsOf<typeof xxxTool.inputSchema>` で導く（v0.6.0）。
 * すべての inputSchema に `additionalProperties: false` を付け、未知の引数は INVALID_ARGUMENT にする。
 */
import type { Tool } from '@modelcontextprotocol/server';
import {
  LAW_FILE_TYPES,
  LIMITS,
  OUTPUT_FORMATS,
  RANGE_LIMITS,
  SCAN_BODY_SECONDS,
  SUPPL_MODES,
} from '../constants.js';
import { AT_PATTERN } from './input-validator.js';
import { type ToolSpec, toMcpTool } from './tool-args.js';

/**
 * search_law / search_fulltext の law_type の選択肢。e-Gov 法令 API v2 の /laws の law_type と応答の law_type、
 * ローカル DB の laws.law_type と同じ値（勅令は ImperialOrder。SPEC-EGOV-SEARCH-LAW-018・SPEC-EGOV-SEARCH-FULLTEXT-038）
 */
const LAW_TYPE_FILTERS = [
  'Constitution',
  'Act',
  'CabinetOrder',
  'ImperialOrder',
  'MinisterialOrdinance',
  'Rule',
] as const;

// ========================================
// Phase 1: Core (e-Gov API v2)
// ========================================
export const searchLawTool = {
  name: 'search_law',
  description:
    '日本の法令を、法令の題名のキーワードや略称で検索します。e-Gov 法令 API v2 を使い、略称は略称辞書で正式名称に直してから探します。total_count は e-Gov で一致した法令の総数で、results の件数（limit 以下）とは限りません。一致が 0 件のときは、条文の本文を探す search_fulltext と略称を確かめる resolve_abbreviation を hint と next_actions で案内します。',
  inputSchema: {
    type: 'object',
    properties: {
      keyword: {
        type: 'string',
        minLength: 1,
        description:
          '検索キーワード。例: "消費税", "労働基準", "育児休業"。略称も可（例: "消法", "労基法"）',
      },
      law_type: {
        type: 'string',
        enum: [...LAW_TYPE_FILTERS],
        description:
          '法令種別で絞り込みます。e-Gov の law_type の値（Constitution=憲法、Act=法律、CabinetOrder=政令、ImperialOrder=勅令、MinisterialOrdinance=府省令、Rule=規則）',
      },
      limit: {
        type: 'integer',
        minimum: 1,
        maximum: LIMITS.searchMax,
        description: `取得件数（1〜${LIMITS.searchMax} の整数。デフォルト: ${LIMITS.searchDefault}）`,
        default: LIMITS.searchDefault,
      },
    },
    required: ['keyword'],
    additionalProperties: false,
  },
} as const satisfies ToolSpec;

export const getLawTool = {
  name: 'get_law',
  description:
    '日本の法令から条文を取得します。略称（消法・所法・労基法 等）に対応し、条・項・号の単位で指定できます。法令名は題名の完全一致だけを使い、一致しなければ候補を付けた LAW_NOT_FOUND を返します。article の条は本則の中から探し、附則の条は suppl_index で附則を指して取ります。article: "前文" で前文を、suppl_index と appendix で附則の別表・様式・付録を 1 つ取れます（本則の別表は取れません）。章・節をまとめて取るときは get_law_range を使います。',
  inputSchema: {
    type: 'object',
    properties: {
      law_name: {
        type: 'string',
        minLength: 1,
        description: '法令名または略称。例: "消費税法", "消法", "労基法", "民法"',
      },
      article: {
        type: 'string',
        description:
          '条番号。例: "30", "30の2", "第30条の2"。漢数字（"第三十条", "三十の二"）と全角数字も可（v0.7.0）。本則の条を探します。附則の条は suppl_index で附則を指してください。"前文" を渡すと前文を返します（search_fulltext の article_num: "前文" をそのまま渡せます）。format="toc" の場合は省略可',
      },
      paragraph: {
        type: 'integer',
        minimum: 1,
        description: '項番号（1 以上の整数）。省略時は条文全体',
      },
      item: {
        type: ['number', 'string'],
        description:
          '号番号。数値（8）か文字列（"8"・"8の2"・"第8号の2"・"八の二"）。枝番号の号（第8号の2）は文字列で指定する。漢数字と全角数字も可（v0.7.0）。項が複数ある条では paragraph も指定する（項が 1 つの条では省略可）。省略時は項全体',
      },
      format: {
        type: 'string',
        enum: [...OUTPUT_FORMATS],
        description:
          '出力形式。"markdown"=条文全文（デフォルト）, "toc"=目次のみ（トークン節約）, "json"=構造化',
        default: 'markdown',
      },
      suppl_index: {
        type: 'integer',
        minimum: 1,
        description:
          '附則の番号（1 以上の整数）。get_toc の suppl_provisions[].index、get_law_range の suppl_index と同じ番号です。渡すと article をその附則の中で探します。省くと本則の中だけを探します',
      },
      appendix: {
        type: 'integer',
        minimum: 1,
        description:
          '附則の別表・様式・付録の番号（1 以上の整数）。suppl_index と一緒に渡し、article・paragraph・item とは一緒に渡せません。get_toc の suppl_provisions[].appendices[].index と同じ番号で、search_fulltext の「附則(3) 別表(2)」なら suppl_index: 3、appendix: 2 です。本則の別表は取れません',
      },
      at: {
        type: 'string',
        pattern: AT_PATTERN,
        description:
          '時点指定。YYYY-MM-DD 形式。例: "2024-04-01" でその時点の条文を取得（e-Gov v2 対応）',
      },
    },
    required: ['law_name'],
    additionalProperties: false,
  },
} as const satisfies ToolSpec;

export const getTocTool = {
  name: 'get_toc',
  description:
    '法令の目次（編・章・節・条の構造）のみを取得する。トークン節約用。本則は `toc`、附則は改正法ごとに `suppl_provisions` へ分けて返す（現行の規定と、改正法ごとの施行日・経過措置を混ぜないため）。既定では附則は見出しと条数だけを返し、`suppl: "full"` で附則の中の条まで返す。depth で階層を浅く打ち切れる（民法・会社法のような大規模法令の概観把握向け）。打ち切ったときは truncated: true と truncated_by: "depth" を返す。truncated が true になるのは depth で刈ったときだけで、応答の大きさでは打ち切らない（get_law_range の truncated は文字数の上限の意味）。応答の toc[].path（例 "Part3/Chapter2"）は get_law_range にそのまま渡せる。前文がある法令は preamble と目次の - 前文 の行で示し（本文は get_law の article: "前文"）、附則ごとの別表・様式・付録は suppl_provisions[].appendices で返す（index は get_law の appendix に渡せる）。',
  inputSchema: {
    type: 'object',
    properties: {
      law_name: {
        type: 'string',
        minLength: 1,
        description: '法令名または略称',
      },
      at: {
        type: 'string',
        pattern: AT_PATTERN,
        description: '時点指定（YYYY-MM-DD）',
      },
      depth: {
        type: 'integer',
        minimum: 1,
        description:
          '本則の構造階層（編・章・節・款・目）を上から何階層まで返すか（1 以上の整数）。最上位の階層から数えるので、編を持つ法令（民法など）では 1 が編まで、章から始まる法令（消費税法など）では 1 が章までです。省略時は全階層',
      },
      suppl: {
        type: 'string',
        enum: [...SUPPL_MODES],
        description:
          '附則をどこまで返すか。"list"（デフォルト）=改正法ごとの見出しと条数だけ、"full"=附則の中の条まで、"none"=附則を返さない。附則は改正法ごとに積み上がり、所得税法は 352 本・条 983 件あるため、既定では見出しだけを返す',
        default: 'list',
      },
      with_amend_titles: {
        type: 'boolean',
        description:
          '附則に改正法の題名を付ける（デフォルト: false）。附則の属性には法令番号しか無いため、改正履歴（get_law_revisions と同じ e-Gov の応答）を 1 回引いて法令番号で照合する。e-Gov の改正履歴は近年の改正が中心なので、それより古い改正法の題名は付かない（付いた本数と付かなかった本数は応答の suppl.amend_law_titles に入る）',
        default: false,
      },
    },
    required: ['law_name'],
    additionalProperties: false,
  },
} as const satisfies ToolSpec;

export const searchFulltextTool = {
  name: 'search_fulltext',
  description:
    '法令の条文本文をキーワードで横断して全文検索します（ローカル SQLite FTS5）。`npx -y @shuji-bonji/houki-egov-mcp@latest --bulk-download-everything` で構築した bulk DB を引きます。略称は正式名称にも展開し（例: "労基法" → "労基法" または "労働基準法"）、通称（例: "インボイス"）は元の語で条が当たらないときだけ正式名称で探し直します。展開したときは expanded_keywords を返します。各ヒットに条番号・snippet・score・DB の鮮度（freshness）を付けて返します。前文と、附則の別表・様式・付録も探します（article_num は "前文"、"附則(1) 別表(1)" の形）。bulk DB が無いときと、DB の版がこの houki-egov-mcp と合わないときは search_law（法令名の題名の一致）に切り替え、その旨と次にすることを note で返します。houki-egov-mcp を更新する前に取り込んだ DB では、結果を返したうえで、取り込み直すコマンドを note と next_actions で案内します（ingest.outdated が true）。DB は作らず、書き換えません。2 文字の語（「相殺」「時効」）は本文の索引（trigram）に載らないため既定では本文を引かず、何をして結果を出したかを応答の short_tokens に返します。keyword 全体が通達などの管轄外の略称（例: "消基通"）なら、DB も e-Gov も引かずに OUT_OF_SCOPE を返します。',
  inputSchema: {
    type: 'object',
    properties: {
      keyword: {
        type: 'string',
        minLength: 1,
        description:
          '検索キーワード。スペース区切りで AND 検索します。法令名・略称を含めると（例: "民法 不法行為", "労基法 時間外"）その法令の条に絞って本文を検索します。「第30条」を含めると該当条番号のヒットを上位に寄せ、法令名 + 条番号だけ（例: "民法 第709条"）ならその条を直接返します（漢数字は未対応）。keyword 全体が略称なら正式名称にも展開し、通称なら元の語で条が当たらないときだけ正式名称で探し直します。keyword 全体が管轄外の略称なら OUT_OF_SCOPE を返します。2 文字の語だけのとき（例: "相殺"）は索引を引けないため、既定では条本文を引かず法令名の照合だけを返します。法令名か 3 文字以上の語を添えると索引で本文を引けます',
      },
      law_type: {
        type: 'string',
        enum: [...LAW_TYPE_FILTERS],
        description:
          '法令種別で絞り込みます。e-Gov の law_type の値（Constitution=憲法、Act=法律、CabinetOrder=政令、ImperialOrder=勅令、MinisterialOrdinance=府省令、Rule=規則）',
      },
      limit: {
        type: 'integer',
        minimum: 1,
        maximum: LIMITS.fulltextMax,
        description: `取得件数（1〜${LIMITS.fulltextMax} の整数。デフォルト: ${LIMITS.fulltextDefault}）`,
        default: LIMITS.fulltextDefault,
      },
      scan_body: {
        type: 'boolean',
        description: `2 文字の語だけのクエリ（例: "相殺"）で、索引を使わずに全法令の条本文を端から照合する（デフォルト: false）。索引を引けない語の本文を探す最後の手段で、${SCAN_BODY_SECONDS}かかり、並び順も関連度順にならない。法令名を添えられるなら（例: "民法 相殺"）そちらが速く正確。3 文字以上の語を含むクエリでは索引を引くので、この引数は効かない`,
        default: false,
      },
    },
    required: ['keyword'],
    additionalProperties: false,
  },
} as const satisfies ToolSpec;

export const resolveAbbreviationTool = {
  name: 'resolve_abbreviation',
  description:
    '略称・通称から正式な法令名と law_id を解決する。略称辞書の内容を確認するための診断ツール。全角英数字・ダッシュ類・全角空白は半角に揃えてから照合する。辞書のエントリはどの管轄でも返し（通達なら houki-nta の管轄）、in_scope と hint で管轄を示す。',
  inputSchema: {
    type: 'object',
    properties: {
      abbr: {
        type: 'string',
        minLength: 1,
        description: '略称。例: "消法", "所法", "労基法", "民"',
      },
    },
    required: ['abbr'],
    additionalProperties: false,
  },
} as const satisfies ToolSpec;

export const getLawRevisionsTool = {
  name: 'get_law_revisions',
  description:
    '法令の改正履歴を取得します。e-Gov v2 の /law_revisions を使います。各改正の公布日・施行日・改正法令番号・状態（current_revision_status。CurrentEnforced=現行、PreviousEnforced=旧法、UnEnforced=未施行）等を返します。並びは施行日の新しい順で、まだ施行されていない改正も含みます。',
  inputSchema: {
    type: 'object',
    properties: {
      law_name: {
        type: 'string',
        minLength: 1,
        description: '法令名または略称。例: "消費税法", "消法", "民法"',
      },
      latest: {
        type: 'integer',
        minimum: 1,
        description: '最新N件のみ返却（1 以上の整数。省略時は全件）。例: 5',
      },
    },
    required: ['law_name'],
    additionalProperties: false,
  },
} as const satisfies ToolSpec;

export const explainLawTypeTool = {
  name: 'explain_law_type',
  description:
    '法令種別（憲法・法律・政令・省令・規則・条例・告示・通達 等）の制定主体・階層上の位置・国民への拘束力・実務上の注意点を解説する。法務専門家でない利用者が「政令と省令の違い」「通達は守らなくていいのか」等を確認するための知識ツール。',
  inputSchema: {
    type: 'object',
    properties: {
      name: {
        type: 'string',
        minLength: 1,
        description:
          '法令種別の名前。例: "法律", "政令", "省令", "規則", "条例", "告示", "通達", "訓令", "憲法"。aliases と e-Gov の法令種別コードも解決します（例: "施行令" → 政令、"施行規則" → 省令、"Act" → 法律、"Constitution" → 憲法、"Rule" → 規則）',
      },
    },
    required: ['name'],
    additionalProperties: false,
  },
} as const satisfies ToolSpec;

// ========================================
// egov#20: 施行令・施行規則の関連付けと条文内の参照抽出（v0.10.0）
// ========================================
export const getRelatedLawsTool = {
  name: 'get_related_laws',
  description:
    '法令名の規則で関連する法令を引きます。法律なら施行令・施行規則、施行令・施行規則なら親の法律と兄弟を、e-Gov に実在するものだけ返します（law_id 付き）。名前の末尾に「施行令」「施行規則」を付けた（落とした）候補だけを試すので、別の名前の下位法令や告示は返りません。法律でも施行令・施行規則でもない法令（省令・政令・規則など）からは候補を作らず、related を空にして note に理由を書きます。網羅性は主張しません。',
  inputSchema: {
    type: 'object',
    properties: {
      law_name: {
        type: 'string',
        minLength: 1,
        description: '法令名または略称。例: "所得税法", "所法", "所得税法施行令"',
      },
    },
    required: ['law_name'],
    additionalProperties: false,
  },
} as const satisfies ToolSpec;

export const getArticleReferencesTool = {
  name: 'get_article_references',
  description:
    '条文本文が引用している参照を取り出します。対象は本則の条だけです（附則の条の本文は get_law の suppl_index で読めます）。他法令の条（法令名と法令番号から law_id を解決）、同一法令内の条・項・号、本文の「附則第N条」（kind: "suppl"。どの附則の条かは特定しません）、「政令で定める」「財務省令で定める」の委任を返し、解決できた参照に get_law（条の無い他法令の参照には get_toc）の引数を next_actions で付けます。委任先は法令単位で、政令は施行令、省令・府令は施行規則を定めた命令の名前が委任の文言と合うときだけ付け、確かでないときは target_law: null にします。「前項」「同法」は解決しません。正規表現で取れた範囲だけを返し、網羅性は主張しません。',
  inputSchema: {
    type: 'object',
    properties: {
      law_name: {
        type: 'string',
        minLength: 1,
        description: '法令名または略称。例: "所得税法", "所法"',
      },
      article: {
        type: 'string',
        minLength: 1,
        description: '条番号。例: "57の2", "第57条の2", "第五十七条の二"',
      },
      paragraph: {
        type: 'integer',
        minimum: 1,
        description:
          '項番号（1 以上の整数）。指定するとその項の本文だけを対象にする。省略時は条全体',
      },
      at: {
        type: 'string',
        pattern: AT_PATTERN,
        description: '時点指定。YYYY-MM-DD 形式（get_law と同じ）',
      },
    },
    required: ['law_name', 'article'],
    additionalProperties: false,
  },
} as const satisfies ToolSpec;

// ========================================
// egov#18: 引用の実在確認（v0.11.0）
// ========================================
export const verifyCitationsTool = {
  name: 'verify_citations',
  description:
    'LLM が組み立てた法令の引用リストを、1 回の呼び出しでまとめて実在確認します。件ごとに found / not_found / ambiguous を返し、リストの中に存在しない引用が混ざっていてもツール全体はエラーにしません。found の件には正式名称・法令番号・条見出し・law_id・URL を付けます。確かめるのは「その条（指定があれば項・号）が e-Gov の法令にあるか」だけで、引用が主張を支えるかどうかは判定しません。略称は略称辞書で正式名称に直してから照合し、法令名は完全一致だけを採ります。条は本則の中で確かめ、附則の条は suppl_index で附則を指してください。',
  inputSchema: {
    type: 'object',
    properties: {
      citations: {
        type: 'array',
        description: `確かめたい引用の配列（最大 ${LIMITS.citationsMax} 件）`,
        minItems: 1,
        maxItems: LIMITS.citationsMax,
        items: {
          type: 'object',
          properties: {
            law_name: {
              type: 'string',
              description: '法令名または略称。例: "所得税法", "所法"。law_id を書くなら省略可',
            },
            law_id: {
              type: 'string',
              description:
                'e-Gov の law_id。例: "340AC0000000033"。law_name より優先する。law_name と両方省略はできない',
            },
            article: {
              type: 'string',
              minLength: 1,
              description: '条番号。例: "30", "30の2", "第三十条の二"',
            },
            paragraph: {
              type: 'integer',
              minimum: 1,
              description: '項番号（1 以上の整数）。省略すると条までを確かめる',
            },
            item: {
              type: ['number', 'string'],
              description:
                '号番号。数値（8）か文字列（"8"・"8の2"・"八の二"）。項が複数ある条で項を書かずに号だけを指定すると ambiguous になる',
            },
            suppl_index: {
              type: 'integer',
              minimum: 1,
              description:
                '附則の番号（1 以上の整数。get_toc の suppl_provisions[].index と同じ）。渡すと article をその附則の中で確かめます。省くと本則の中だけで確かめます',
            },
            label: {
              type: 'string',
              description: '引用元の表示文字列。判定には使わず、そのまま results に返す',
            },
          },
          required: ['article'],
          additionalProperties: false,
        },
      },
      at: {
        type: 'string',
        pattern: AT_PATTERN,
        description: '時点指定。YYYY-MM-DD 形式。全件に同じ時点を適用する',
      },
    },
    required: ['citations'],
    additionalProperties: false,
  },
} as const satisfies ToolSpec;

// ========================================
// egov#22: 章・節単位の分割取得（v0.14.0）
// ========================================
export const getLawRangeTool = {
  name: 'get_law_range',
  description:
    '法令の編・章・節・款・目のいずれか、または附則 1 本を範囲にして、その中の条を本文ごと取得する。1 条ずつ引く get_law と、目次だけを返す get_toc の間を埋める（民法・会社法・消費税法のように get_law で 1 条ずつ引くと手数がかかり、法令全体では長すぎる場合に使う）。範囲は条の単位で文字数の上限まで返し、入り切らなかったときは truncated と続きの条番号（next_from_article）を返す。返した範囲（パス・見出し・条の数・最初と最後の条）は応答の range に入る。附則 1 本の範囲では、条の後に附則の別表・様式・付録を文字数の上限に収まる分だけ入れ、入れたかどうかを range.appendices[].returned に、入れなかったものの get_law での取り方を range.next_actions に返す。',
  inputSchema: {
    type: 'object',
    properties: {
      law_name: {
        type: 'string',
        minLength: 1,
        description: '法令名または略称。例: "民法", "会社法", "消法"',
      },
      part: {
        type: ['string', 'number'],
        description:
          '編の番号。"3" / 3 / "三" / "第三編" / 枝番号は "2の2"。上位の階層は無いので単独で指定できる',
      },
      chapter: {
        type: ['string', 'number'],
        description:
          '章の番号。章番号は編ごとに振り直されるため（民法には第一章が 5 つある）、編を持つ法令では part も指定する。指定が複数の範囲に当たるときは、候補のパスを付けた INVALID_ARGUMENT を返す',
      },
      section: {
        type: ['string', 'number'],
        description: '節の番号。上位の part / chapter も指定すると範囲が一つに決まる',
      },
      subsection: {
        type: ['string', 'number'],
        description: '款の番号',
      },
      division: {
        type: ['string', 'number'],
        description: '目の番号',
      },
      path: {
        type: 'string',
        description:
          '範囲のパス。get_toc が返す toc[].path をそのまま渡せる。例: "Part3/Chapter2"（民法第三編第二章）、"Chapter2/Section1/Subsection2"。編・章・節の番号との同時指定はできない',
      },
      suppl_index: {
        type: 'integer',
        minimum: 1,
        description:
          '附則の番号（1 以上の整数）。get_toc が返す suppl_provisions[].index と同じ番号で、search_fulltext が「附則(3) 1」と表示する番号でもある。条を持たず項だけで書かれた附則は、範囲の本文をそのまま返す',
      },
      from_article: {
        type: 'string',
        description:
          '範囲の中のこの条から返す。前の応答が truncated だったときに next_from_article の値を渡して続きを取る。例: "561", "548の4", "第五百六十一条"',
      },
      max_chars: {
        type: 'integer',
        description: `返す条本文の文字数の上限（デフォルト: ${RANGE_LIMITS.defaultMaxChars}、${RANGE_LIMITS.minMaxChars}〜${RANGE_LIMITS.maxMaxChars}）。条の途中では切らないため、1 条目だけは上限を超えても返す`,
        minimum: RANGE_LIMITS.minMaxChars,
        maximum: RANGE_LIMITS.maxMaxChars,
        default: RANGE_LIMITS.defaultMaxChars,
      },
      at: {
        type: 'string',
        pattern: AT_PATTERN,
        description: '時点指定。YYYY-MM-DD 形式（get_law と同じ）',
      },
    },
    required: ['law_name'],
    additionalProperties: false,
  },
} as const satisfies ToolSpec;

// ========================================
// egov#19: 添付ファイルと法令本文ファイル（v0.15.0）
// ========================================
export const listAttachmentsTool = {
  name: 'list_attachments',
  description:
    '法令に付いている添付ファイル（別表・様式・別記の図。jpg / pdf）の一覧を返す。各ファイルに、認証なしで開ける取得 URL と、法令の中の置き場所（「別表第一（第一条関係）」「附録第十一号様式」のような見出しと関係条文、条の中なら条番号）を付ける。get_law の条文には図の中身が入らないので、別表・様式の図が要るときにこのツールで URL を取る。pdf は pdf-reader-mcp の read_url に url を渡して読める。ファイルの中身は返さない。',
  inputSchema: {
    type: 'object',
    properties: {
      law_name: {
        type: 'string',
        minLength: 1,
        description: '法令名または略称。例: "戸籍法施行規則", "国旗及び国歌に関する法律"',
      },
      at: {
        type: 'string',
        pattern: AT_PATTERN,
        description:
          '時点指定。YYYY-MM-DD 形式（get_law と同じ）。添付ファイルは法令履歴ごとに付くので、時点を変えると一覧も変わる',
      },
    },
    required: ['law_name'],
    additionalProperties: false,
  },
} as const satisfies ToolSpec;

export const getAttachmentTool = {
  name: 'get_attachment',
  description:
    '添付ファイル 1 件（src 指定）か、その法令履歴の添付ファイルをまとめた zip（src 省略）を取る。既定では e-Gov からファイルを取らず、URL とメタ情報（ファイル名・種別・置き場所）だけを返す。save: true のときだけファイルを取得してサーバー側の保存先（既定は XDG_CACHE_HOME か ~/.cache の下の houki-egov-mcp/files/。環境変数 HOUKI_EGOV_FILES_DIR で変更）に書き、絶対パスを返す。保存先はツールの引数では指定できない。base64 の中身は返さない。',
  inputSchema: {
    type: 'object',
    properties: {
      law_name: {
        type: 'string',
        minLength: 1,
        description: '法令名または略称',
      },
      src: {
        type: 'string',
        description:
          'list_attachments が返す attachments[].src（例 "./pict/H11HO127-001.jpg"）。ファイル名だけ（"H11HO127-001.jpg"）でも引ける。省略すると添付ファイル全部の zip',
      },
      at: {
        type: 'string',
        pattern: AT_PATTERN,
        description: '時点指定。YYYY-MM-DD 形式。list_attachments と同じ時点を渡す',
      },
      save: {
        type: 'boolean',
        description:
          'true でファイルを取得してディスクに保存し、応答の saved.path に絶対パスを返す（デフォルト: false）。false のときは URL だけを返し、e-Gov からファイルは取らない',
        default: false,
      },
    },
    required: ['law_name'],
    additionalProperties: false,
  },
} as const satisfies ToolSpec;

export const getLawFileTool = {
  name: 'get_law_file',
  description:
    '法令本文を 1 つのファイル（xml / json / html / rtf / docx）で取る道を返す。既定では認証なしで開ける URL だけを返し、save: true のときだけファイルを取得してサーバー側の保存先（既定は XDG_CACHE_HOME か ~/.cache の下の houki-egov-mcp/files/。環境変数 HOUKI_EGOV_FILES_DIR で変更）に書いて絶対パスを返す。条文を読むだけなら get_law / get_law_range のほうが小さく済む（民法の xml は 1.6 MB、docx は 182 KB）。人が Word や ブラウザーで開く版が要るとき（docx / html / rtf）と、法令 XML をそのまま処理したいとき（xml / json）のためのツール。',
  inputSchema: {
    type: 'object',
    properties: {
      law_name: {
        type: 'string',
        minLength: 1,
        description: '法令名または略称。例: "民法", "消法"',
      },
      file_type: {
        type: 'string',
        enum: [...LAW_FILE_TYPES],
        description:
          'ファイル種別。xml = 法令標準 XML、json = e-Gov の JSON、html、rtf、docx（Word）',
      },
      at: {
        type: 'string',
        pattern: AT_PATTERN,
        description:
          '時点指定。YYYY-MM-DD 形式。その時点以前で最新の履歴の本文ファイルになる（e-Gov の asof）',
      },
      save: {
        type: 'boolean',
        description:
          'true でファイルを取得してディスクに保存し、応答の saved.path に絶対パスを返す（デフォルト: false）。保存すると e-Gov のファイル名から法令履歴 ID（saved.law_revision_id）が分かる',
        default: false,
      },
    },
    required: ['law_name', 'file_type'],
    additionalProperties: false,
  },
} as const satisfies ToolSpec;

/** tools/list に出すツールの一覧（定義の順） */
export const tools: Tool[] = [
  searchLawTool,
  getLawTool,
  getTocTool,
  getLawRangeTool,
  searchFulltextTool,
  resolveAbbreviationTool,
  getLawRevisionsTool,
  explainLawTypeTool,
  getRelatedLawsTool,
  getArticleReferencesTool,
  verifyCitationsTool,
  listAttachmentsTool,
  getAttachmentTool,
  getLawFileTool,
].map(toMcpTool);
