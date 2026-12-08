/**
 * What the composer suggests for a mention, hashtag or emoji being typed: accounts and hashtags
 * from the server, and custom and Unicode emoji by shortcode.
 * @module
 */
import type { Account, Client, CustomEmoji } from "../../api/mod.ts";
import { wait } from "../../session/context.ts";
import { compare, rank, type Ranked } from "./emoji-rank.ts";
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

/** An emoji to complete a shortcode to. */
export type EmojiSuggestion = Extract<Suggestion, { kind: "emoji" }>;

/** The calls suggestions make. */
export type SuggestionsApi = Pick<Client, "search"> & {
    accounts: Pick<Client["accounts"], "search"> & {
        following(
            id: string,
            query: { limit?: number },
        ): Promise<{ readonly items: readonly Account[] }>;
    };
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

/** How many followed accounts to ask for, and how many accounts to suggest for a mention. */
const followingLimit = 40;
const mentionLimit = 8;

/** The longest mention that is also matched against the accounts followed. */
const localLength = 3;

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

type Candidate = Ranked & { suggestion: Suggestion };

const asSuggestion = (account: Account): Suggestion => ({
    kind: "account",
    account,
    text: `@${account.acct}`,
});

/** The accounts whose address, username or name starts with `query`. */
const startingWith = (accounts: readonly Account[], query: string): Account[] => {
    const lower = query.toLowerCase();

    return accounts.filter((account) =>
        [account.acct, account.username, account.display_name].some((name) =>
            name.toLowerCase().startsWith(lower)
        )
    );
};

/** Finds what to complete a typed mention, hashtag or emoji to. */
export class Suggestions {
    readonly #api: SuggestionsApi;
    readonly #sleep: (ms: number) => Promise<void>;
    readonly #loadUnicode: () => Promise<UnicodeShortcodes>;
    readonly #accountId: string;
    readonly #recent: () => EmojiSuggestion[];
    #followed?: Promise<readonly Account[]>;
    #custom?: Promise<CustomEmoji[]>;
    #unicode?: Promise<UnicodeEmoji[]>;

    constructor(
        api: SuggestionsApi,
        /** The account that is posting, whose followed accounts a mention suggests. */
        accountId: string,
        options: {
            sleep?: (ms: number) => Promise<void>;
            loadUnicode?: () => Promise<UnicodeShortcodes>;
            /** The emoji used lately, which a bare colon suggests. */
            recent?: () => EmojiSuggestion[];
        } = {},
    ) {
        this.#api = api;
        this.#accountId = accountId;
        this.#recent = options.recent ?? (() => []);
        this.#sleep = options.sleep ?? wait;
        this.#loadUnicode = options.loadUnicode ?? loadIamcal;
    }

    /**
     * The suggestions for `match`, best first. A bare `:` gives the recent emoji and a bare `@` the
     * followed accounts. Other mentions and hashtags wait for a pause in typing, and a short
     * mention starts with the followed accounts that fit. Throws if a request fails, or when
     * `signal` aborts.
     */
    async find(
        match: Pick<SuggestionMatch, "query"> & { kind: SearchKind },
        signal?: AbortSignal,
    ): Promise<Suggestion[]> {
        const { kind, query } = match;
        if (kind === "emoji") {
            return query === ""
                ? this.#recent().slice(0, emojiLimit)
                : await this.#emojis(query.toLowerCase(), signal);
        }
        if (kind === "mention") return await this.#mentions(query, signal);

        await this.#sleep(debounce);
        signal?.throwIfAborted();

        const { hashtags } = await this.#api.search({
            q: query,
            type: "hashtags",
            limit: searchLimit,
        }, { signal });
        signal?.throwIfAborted();

        return hashtags.map((tag) => ({ kind: "hashtag", name: tag.name, text: `#${tag.name}` }));
    }

    async #mentions(query: string, signal?: AbortSignal): Promise<Suggestion[]> {
        if (query === "") {
            const followed = await this.#followedAccounts();
            signal?.throwIfAborted();

            return followed.slice(0, mentionLimit).map(asSuggestion);
        }

        // If the followed accounts can't be loaded, the server search still answers.
        const followed = query.length <= localLength
            ? this.#followedAccounts().catch((): readonly Account[] => [])
            : Promise.resolve([]);

        await this.#sleep(debounce);
        signal?.throwIfAborted();

        const nearby = startingWith(await followed, query);
        let found: readonly Account[];
        try {
            found = await this.#api.accounts.search({
                q: query,
                limit: searchLimit,
                resolve: query.includes("@"),
            }, { signal });
        } catch (error) {
            if (nearby.length === 0 || signal?.aborted) throw error;

            return nearby.slice(0, mentionLimit).map(asSuggestion);
        }
        signal?.throwIfAborted();

        const ids = new Set(nearby.map(({ id }) => id));

        return [...nearby, ...found.filter(({ id }) => !ids.has(id))].slice(0, mentionLimit)
            .map(asSuggestion);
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

    #followedAccounts(): Promise<readonly Account[]> {
        this.#followed ??= this.#api.accounts.following(this.#accountId, { limit: followingLimit })
            .then((page) => page.items).catch((error) => {
                this.#followed = undefined;

                throw error;
            });

        return this.#followed;
    }

    #unicodeEmojis(): Promise<UnicodeEmoji[]> {
        this.#unicode ??= this.#loadUnicode().then(toUnicodeEmojis).catch((error) => {
            this.#unicode = undefined;

            throw error;
        });

        return this.#unicode;
    }
}
