/**
 * What the text of a search asks for, and the hrefs of its results.
 * @module
 */

/** The kinds of results, as the tabs show them. */
export type SearchTab = "all" | "people" | "posts" | "tags";

/** What a search's text is, with the query `q` to use for it. */
export type SearchText =
    | { readonly kind: "text"; readonly q: string }
    /** An account on another server, as `name@host`. */
    | { readonly kind: "address"; readonly q: string; readonly host: string }
    /** A URL to send with `resolve`. */
    | { readonly kind: "link"; readonly q: string; readonly host: string }
    /** A link to a page of this server. */
    | { readonly kind: "page"; readonly q: string; readonly path: string };

/** The longest query the server takes. */
const MAX_LENGTH = 500;

/** How long typing pauses before a search. */
export const SEARCH_PAUSE = 150;

/** The shortest text that finds people for a visitor, as the server has it. */
const VISITOR_MIN_LENGTH = 5;

/** What a visitor is told while their text is too short to find people. */
export const TOO_SHORT = `Type ${VISITOR_MIN_LENGTH} characters to find people.`;

const ADDRESS = /^@?([^\s@/?#:]+)@([^\s@/?#:.]+(?:\.[^\s@/?#:.]+)+(?::\d+)?|localhost:\d+)$/i;

/** `part` of a URL's path without its percent encoding, or as it is if that is broken. */
const decoded = (part: string): string => {
    try {
        return decodeURIComponent(part);
    } catch {
        return part;
    }
};

const pathOf = (url: URL): string => url.pathname.replace(/\/$/, "");

const readOwnLink = (q: string, url: URL): SearchText => {
    const path = pathOf(url);

    return /^\/(?:@[^/]+(?:\/[A-Za-z0-9_-]+)?|tags\/[^/]+)$/.test(path)
        ? { kind: "page", q, path }
        : { kind: "text", q };
};

/** Reads the links of another server's web app, which its search doesn't take as they are. */
const readRemoteLink = (q: string, url: URL): SearchText => {
    // The server reads only a lower-case scheme as a URL, and searches for anything else.
    const typed = q.replace(/^https?/i, (scheme) => scheme.toLowerCase());
    const link: SearchText = { kind: "link", q: typed, host: url.host };
    // The tabs of a profile lead to the profile, and their names would pass for a post's id.
    const path = pathOf(url)
        .replace(/^(\/@[^/]+)\/(?:with_replies|media|followers|following)$/, "$1");

    const tag = /^\/tags\/([^/]+)$/.exec(path);
    if (tag !== null) return { kind: "text", q: `#${decoded(tag[1])}` };

    const match = /^\/@([^/@]+)(@[^/@]+)?(\/[A-Za-z0-9_-]+)?$/.exec(path);
    if (match === null) return link;

    const [, name, third, post] = match;
    if (post !== undefined) {
        if (third !== undefined) return link;

        const entities = `${url.protocol}//${url.host}/.versia/v0.7/entities`;

        return { ...link, q: `${entities}/pub.versia:social/Note${post}` };
    }

    const host = third === undefined ? url.host : decoded(third.slice(1));

    return { kind: "address", q: `${decoded(name)}@${host}`, host: host.toLowerCase() };
};

/**
 * What `text` asks for on the server at `origin`, whose accounts are at `domain`. Undefined when
 * it is blank.
 */
export const readText = (
    text: string,
    origin: string,
    domain: string | undefined,
): SearchText | undefined => {
    // The cut mustn't leave half of a surrogate pair.
    const q = text.trim().slice(0, MAX_LENGTH).replace(/[\uD800-\uDBFF]$/, "");
    if (q === "") return undefined;

    const own = [new URL(origin).host, domain?.toLowerCase()];

    if (/^https?:\/\/\S+$/i.test(q) && URL.canParse(q)) {
        const url = new URL(q);

        return own.includes(url.host) ? readOwnLink(q, url) : readRemoteLink(q, url);
    }

    const match = ADDRESS.exec(q);
    if (match === null) return { kind: "text", q };

    const [, name, typed] = match;
    const host = typed.toLowerCase();

    return own.includes(host)
        ? { kind: "text", q }
        : { kind: "address", q: `${name}@${typed}`, host };
};

/** Whether the server looks for people by this text, which for a visitor has to be long enough. */
export const findsPeople = (
    { kind, q }: Pick<SearchText, "kind" | "q">,
    signedIn: boolean,
): boolean => signedIn || kind !== "text" || q.replace(/^@/, "").length >= VISITOR_MIN_LENGTH;

/** The address the server asks another one about, which it does only for a signed-in viewer. */
export const lookupOf = (
    found: SearchText,
    signedIn: boolean,
): Extract<SearchText, { kind: "address" }> | undefined =>
    signedIn && found.kind === "address" ? found : undefined;

/** The href of the page of the tag `name`. */
export const tagHref = (name: string): string => `/tags/${encodeURIComponent(name)}`;

/** The href of the results of a search for `q`, on `tab`. */
export const searchHref = (q: string, tab: SearchTab = "all"): string => {
    const query = new URLSearchParams({ q });
    if (tab !== "all") query.set("type", tab);

    return `/explore/search?${query}`;
};

/** The tab the `type` of a results href names. */
export const tabOf = (type: string | null): SearchTab =>
    type === "people" || type === "posts" || type === "tags" ? type : "all";
