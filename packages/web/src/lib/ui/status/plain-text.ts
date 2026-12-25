/**
 * Plain text: a status's sanitised HTML as text, and text put in quotes.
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

/** `html` with its tags removed and its entities decoded. */
const strip = (html: string): string =>
    html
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
        );

/** `html` with its tags removed, paragraphs and line breaks as spaces, and entities decoded. */
export const plainText = (html: string): string =>
    strip(html.replaceAll(/<\/p>|<br\s*\/?>/gi, " ")).replaceAll(/\s+/g, " ").trim();

/** `html` as plain text that keeps its lines, with a blank one between paragraphs. */
export const textWithLines = (html: string): string =>
    strip(
        html
            .replaceAll(/(?:<br\s*\/?>|<\/li>)\n?/gi, "\n")
            .replaceAll(/<\/(?:p|blockquote|pre|ul|ol|h[1-6])>\n?/gi, "\n\n"),
    ).replaceAll(/\n{3,}/g, "\n\n").trim();

/** `text` in quotes, with its direction kept from the text around it. */
export const quoted = (text: string): string => `“\u2068${text}\u2069”`;
