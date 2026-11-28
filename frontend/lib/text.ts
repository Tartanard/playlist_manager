const SPECIAL: Record<string, string> = { œ: "oe", æ: "ae", ß: "ss", ø: "o", ł: "l", đ: "d", "’": "'", "‘": "'" };

/** Lower case, no accents. Same rules as backend/src/utils/text.js. */
export function fold(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[œæßøłđ’‘]/g, (c) => SPECIAL[c]);
}
