const EMOJI_PREFIX = /^[\p{Extended_Pictographic}\u200D\uFE0F\s]+/u;
const NUMBER_PREFIX = /^(?:\d+(?:\.\d+)+[.)]?|\d+[.)])\s+/;

/**
 * COM-PARSE-38: the form in which a heading is compared with a section name. It is lower-cased and trimmed, and has no
 * trailing colon, no emoji in front and no section number in front ("1.", "2)", "2.1.", "3.2.1"), in either order.
 */
export function normaliseHeading(heading: string): string {
  let s = heading.trim().toLowerCase();
  let before: string;
  do {
    before = s;
    s = s.replace(EMOJI_PREFIX, '').replace(NUMBER_PREFIX, '');
  } while (s !== before);
  return s.replace(/:$/, '').trim();
}
