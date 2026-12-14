/**
 * ルビ（`Ruby` の中の `Rt`）の中身の分け方。
 *
 * 一括ダウンロードの取り込み（SPEC-EGOV-CLI-BULK-DOWNLOAD-034）と、e-Gov 法令 API から取った条文を
 * 文字列にするとき（SPEC-EGOV-COMMON-LAW-TEXT-001）で同じ分け方を使うので、式を 1 か所に置く。
 */

/** 読みと傍点の `Rt` の中身（ひらがな・カタカナ・長音・`ヽ`・`・` だけ。空も含む） */
const READING_OR_EMPHASIS_RT = /^[ぁ-ゖァ-ヺーヽ・]*$/;

/**
 * `Rt` の中身が読みか傍点（条文の字ではないもの）なら true。
 * false のとき（化合物名の肩付きの数字、字の上の線など）は、振られている字のすぐ後ろに置く。
 */
export function isReadingOrEmphasisRt(rtText: string): boolean {
  return READING_OR_EMPHASIS_RT.test(rtText);
}
