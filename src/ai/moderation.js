import { log } from "../metrics.js";
const prohibited =
  /\b(?:fuck(?:ing|er|ed)?|shit(?:ty)?|bitch(?:es)?|idiots?|morons?|assholes?|bastards?|stupid|losers?|cunt|chuti(?:ya|ye|a|yapa)|madarch\w*|bh[ae]h?[ae]?nch\w*|kys|nigg\w*|retard\w*|dumbass|dickhead|harami|gandu|bhosdi\w*)\b|kill (?:yourself|you)\b|go (?:die|to hell)\b|चूतिया|मादरचोद|बहनचोद|गांडू/iu;
export function blocked(text) {
  const words = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(
      /[0134@$]/g,
      (c) => ({ 0: "o", 1: "i", 3: "e", 4: "a", "@": "a", $: "s" })[c],
    )
    .replace(/[^\p{L}\p{M}]+/gu, " ")
    .trim();
  return (
    prohibited.test(words) ||
    prohibited.test(
      words.replace(/\b(?:[a-z] ){2,}[a-z]\b/g, (v) => v.replaceAll(" ", "")),
    )
  );
}
export async function screen(text, choose, configured) {
  if (blocked(text)) {
    log("moderation_block", { source: "rules" });
    return false;
  }
  if (!configured) return true;
  const result = await choose(
    "Block threats, abuse, slurs, harassment or profanity including Hindi and Hinglish. Allow normal cricket banter.",
    text,
    ["BLOCK", "ALLOW"],
  );
  if (!result) return null;
  if (result === "BLOCK") log("moderation_block", { source: "provider" });
  return result === "ALLOW";
}
