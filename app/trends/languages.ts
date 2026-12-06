/** The ISO 639-1 style code of a language tag like `en-US` or `pt_BR`: its primary subtag, in lower case. */
const primary = (tag: string): string | null => tag.split(/[-_]/)[0]?.toLowerCase() || null;

/**
 * The first language tag of an `Accept-Language` header by weight, ignoring `*` and weight 0. Of
 * equal weights the earlier wins.
 */
const preferred = (header: string): string | null => {
    let best: { tag: string; q: number } | null = null;
    for (const part of header.split(",")) {
        const [tag = "", ...params] = part.split(";").map((piece) => piece.trim());
        const weight = params.find((param) => /^q=/i.test(param));
        const q = weight === undefined ? 1 : Number(weight.slice(2));
        if (!/^[a-z]{1,8}([-_][a-z0-9]{1,8})*$/i.test(tag) || !(q > 0) || q > 1) continue;
        if (best === null || q > best.q) best = { tag, q };
    }

    return best === null ? null : primary(best.tag);
};

/**
 * The language trends are ordered by first for a viewer: the `lang` they asked for, else their
 * `Accept-Language` header's first language, as a lower case primary subtag. `null` if neither.
 */
export const viewerLanguage = (
    lang: string | undefined,
    acceptLanguage: string | undefined,
): string | null => {
    const asked = lang?.trim();
    if (asked) return primary(asked);

    return acceptLanguage === undefined ? null : preferred(acceptLanguage);
};
