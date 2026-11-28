/**
 * Fold a string for searching: lower case, no accents, plain apostrophes.
 * "Éphémère" -> "ephemere", "Cœur" -> "coeur".
 * Only the combining diacritics block is removed, so marks that carry meaning in other
 * scripts (e.g. Hindi vowel signs) are kept.
 */
const SPECIAL = { œ: 'oe', æ: 'ae', ß: 'ss', ø: 'o', ł: 'l', đ: 'd', '’': "'", '‘': "'" };

function fold(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[œæßøłđ’‘]/g, (c) => SPECIAL[c]);
}

module.exports = { fold };
