/**
 * A status's sanitised HTML as plain text, for a short excerpt.
 * @module
 */

const ENTITIES: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
};

// Not NUL, a lone surrogate or past the last code point.
const isCharacter = (code: number): boolean =>
    code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);

/** `html` with its tags removed, paragraphs and line breaks as spaces, and entities decoded. */
export const plainText = (html: string): string =>
    html
        .replaceAll(/<\/p>|<br\s*\/?>/gi, " ")
        .replaceAll(/<(?:[^>"']|"[^"]*"|'[^']*')*>/g, "")
        .replaceAll(
            /&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi,
            (match, dec?: string, hex?: string, name?: string) => {
                const code = dec !== undefined
                    ? Number(dec)
                    : hex !== undefined
                    ? parseInt(hex, 16)
                    : undefined;
                if (code !== undefined) {
                    return isCharacter(code) ? String.fromCodePoint(code) : match;
                }

                return ENTITIES[name?.toLowerCase() ?? ""] ?? match;
            },
        )
        .replaceAll(/\s+/g, " ")
        .trim();
