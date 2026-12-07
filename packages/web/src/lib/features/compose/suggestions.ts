/**
 * What the composer suggests for a mention, hashtag or emoji being typed: accounts and hashtags
 * from the server, and custom and Unicode emoji by shortcode.
 * @module
 */
import type { Account, Client, CustomEmoji } from "../../api/mod.ts";
import { wait } from "../../session/context.ts";
import type { SearchKind, SuggestionMatch } from "./editor/suggest.ts";

/** One thing to complete the typed text to. `text` is what replaces it in the post. */
export type Suggestion =
    | { kind: "account"; account: Account; text: string }
    | { kind: "hashtag"; name: string; text: string }
    | {
        kind: "emoji";
        /** Without the colons. */
        shortcode: string;
        text: string;
        /** The picture of a custom emoji. */
        url?: string;
        /** The character of a Unicode emoji. */
        unicode?: string;
    };

/** The calls suggestions make. */
export type SuggestionsApi = Pick<Client, "search"> & {
    accounts: Pick<Client["accounts"], "search">;
    emojis: Pick<Client["emojis"], "list">;
};

/** Unicode emoji's shortcodes by hexcode, as `emojibase-data` has them. */
type UnicodeShortcodes = Record<string, string | string[]>;

/** A Unicode emoji with all the shortcodes it goes by. */
type UnicodeEmoji = { character: string; shortcodes: string[] };

/** How long to wait for the typing to pause before searching the server, in milliseconds. */
const debounce = 150;

/** How many accounts or hashtags to ask for. */
const searchLimit = 5;

/** How many emoji to suggest. */
const emojiLimit = 8;

const loadIamcal = async (): Promise<UnicodeShortcodes> =>
    (await import("emojibase-data/en/shortcodes/iamcal.json", { with: { type: "json" } })).default;

/** The emoji a hexcode like `1F468-200D-1F4BB` stands for, with a text-style one made colourful. */
const toCharacter = (hexcode: string): string => {
    const points = hexcode.split("-").map((part) => Number.parseInt(part, 16));
    const character = String.fromCodePoint(...points);

    return points.length === 1 && !/\p{Emoji_Presentation}/u.test(character)
        ? `${character}\uFE0F`
        : character;
};

const toUnicodeEmojis = (data: UnicodeShortcodes): UnicodeEmoji[] =>
    Object.entries(data).map(([hexcode, shortcodes]) => ({
        character: toCharacter(hexcode),
        shortcodes: Array.isArray(shortcodes) ? shortcodes : [shortcodes],
    }));

/** How well `shortcode` fits `query`, lower being better, or undefined if it doesn't. */
const rank = (shortcode: string, query: string): number | undefined => {
    const lower = shortcode.toLowerCase();
    if (lower.startsWith(query)) return 0;
    if (lower.split("_").some((word) => word.startsWith(query))) return 1;

    return lower.includes(query) ? 2 : undefined;
};

type Candidate = { rank: number; custom: boolean; shortcode: string; suggestion: Suggestion };

const compare = (a: Candidate, b: Candidate): number =>
    a.rank - b.rank || Number(b.custom) - Number(a.custom) ||
    a.shortcode.length - b.shortcode.length || a.shortcode.localeCompare(b.shortcode);

/** Finds what to complete a typed mention, hashtag or emoji to. */
export class Suggestions {
    readonly #api: SuggestionsApi;
    readonly #sleep: (ms: number) => Promise<void>;
    readonly #loadUnicode: () => Promise<UnicodeShortcodes>;
    #custom?: Promise<CustomEmoji[]>;
    #unicode?: Promise<UnicodeEmoji[]>;

    constructor(
        api: SuggestionsApi,
        options: {
            sleep?: (ms: number) => Promise<void>;
            loadUnicode?: () => Promise<UnicodeShortcodes>;
        } = {},
    ) {
        this.#api = api;
        this.#sleep = options.sleep ?? wait;
        this.#loadUnicode = options.loadUnicode ?? loadIamcal;
    }

    /**
     * The suggestions for `match`, best first. Mentions and hashtags wait for a pause in typing.
     * Throws if a request fails, or when `signal` aborts.
     */
    async find(
        match: Pick<SuggestionMatch, "query"> & { kind: SearchKind },
        signal?: AbortSignal,
    ): Promise<Suggestion[]> {
        const { kind, query } = match;
        if (kind === "emoji") return await this.#emojis(query.toLowerCase(), signal);

        await this.#sleep(debounce);
        signal?.throwIfAborted();

        if (kind === "mention") {
            const accounts = await this.#api.accounts.search({
                q: query,
                limit: searchLimit,
                resolve: query.includes("@"),
            }, { signal });
            signal?.throwIfAborted();

            return accounts.map((account) => ({
                kind: "account",
                account,
                text: `@${account.acct}`,
            }));
        }

        const { hashtags } = await this.#api.search({
            q: query,
            type: "hashtags",
            limit: searchLimit,
        }, { signal });
        signal?.throwIfAborted();

        return hashtags.map((tag) => ({ kind: "hashtag", name: tag.name, text: `#${tag.name}` }));
    }

    async #emojis(query: string, signal?: AbortSignal): Promise<Suggestion[]> {
        const [custom, unicode] = await Promise.all([this.#customEmojis(), this.#unicodeEmojis()]);
        signal?.throwIfAborted();

        const candidates: Candidate[] = [];

        for (const emoji of custom) {
            const fit = emoji.visible_in_picker ? rank(emoji.shortcode, query) : undefined;
            if (fit === undefined) continue;

            candidates.push({
                rank: fit,
                custom: true,
                shortcode: emoji.shortcode,
                suggestion: {
                    kind: "emoji",
                    shortcode: emoji.shortcode,
                    text: `:${emoji.shortcode}:`,
                    url: emoji.url,
                },
            });
        }

        for (const { character, shortcodes } of unicode) {
            let best: Candidate | undefined;

            for (const shortcode of shortcodes) {
                const fit = rank(shortcode, query);
                if (fit === undefined) continue;

                const candidate: Candidate = {
                    rank: fit,
                    custom: false,
                    shortcode,
                    suggestion: { kind: "emoji", shortcode, text: character, unicode: character },
                };
                if (!best || compare(candidate, best) < 0) best = candidate;
            }
            if (best) candidates.push(best);
        }

        return candidates.sort(compare).slice(0, emojiLimit).map((candidate) =>
            candidate.suggestion
        );
    }

    // The loads are shared by every call, so they don't take a call's signal. A failed one is
    // dropped, so the next call retries.
    #customEmojis(): Promise<CustomEmoji[]> {
        this.#custom ??= this.#api.emojis.list().catch((error) => {
            this.#custom = undefined;

            throw error;
        });

        return this.#custom;
    }

    #unicodeEmojis(): Promise<UnicodeEmoji[]> {
        this.#unicode ??= this.#loadUnicode().then(toUnicodeEmojis).catch((error) => {
            this.#unicode = undefined;

            throw error;
        });

        return this.#unicode;
    }
}
