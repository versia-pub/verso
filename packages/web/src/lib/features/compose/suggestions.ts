/**
 * What the composer suggests for a mention, hashtag or emoji being typed: accounts and hashtags
 * from the server, and emoji from the composer's catalog.
 * @module
 */
import type { Account, Client } from "../../api/mod.ts";
import { wait } from "../../session/context.ts";
import type { Emoji, EmojiCatalog } from "../emoji/emoji-catalog.ts";
import { pickedEmoji } from "../emoji/emoji-pick.ts";
import type { SkinTone } from "../emoji/skin-tone.ts";
import type { SearchKind, SuggestionMatch } from "./editor/suggest.ts";

/** One thing to complete the typed text to. `text` is what replaces it in the post. */
export type Suggestion =
    | { kind: "account"; account: Account; text: string }
    | { kind: "hashtag"; name: string; text: string }
    | ({ kind: "emoji" } & Emoji);

/** The calls suggestions make. */
export type SuggestionsApi = Pick<Client, "search"> & {
    accounts: Pick<Client["accounts"], "search"> & {
        following(
            id: string,
            query: { limit?: number },
        ): Promise<{ readonly items: readonly Account[] }>;
    };
};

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

const asEmoji = (emoji: Emoji): Suggestion => ({ kind: "emoji", ...emoji });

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
    readonly #accountId: string;
    readonly #recent: () => Emoji[];
    readonly #catalog: () => EmojiCatalog | undefined;
    readonly #tone: () => SkinTone;
    #followed?: Promise<readonly Account[]>;

    constructor(
        api: SuggestionsApi,
        /** The account that is posting, whose followed accounts a mention suggests. */
        accountId: string,
        options: {
            sleep?: (ms: number) => Promise<void>;
            /** The emoji used lately, which a bare colon suggests. */
            recent?: () => Emoji[];
            /** The catalog an emoji query searches, if it has loaded. */
            catalog?: () => EmojiCatalog | undefined;
            /** The skin tone to give Unicode emoji. */
            tone?: () => SkinTone;
        } = {},
    ) {
        this.#api = api;
        this.#accountId = accountId;
        this.#recent = options.recent ?? (() => []);
        this.#sleep = options.sleep ?? wait;
        this.#catalog = options.catalog ?? (() => undefined);
        this.#tone = options.tone ?? (() => "default");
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
                ? this.#recent().slice(0, emojiLimit).map(asEmoji)
                : await this.#emojis(query, signal);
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
        const catalog = this.#catalog();
        if (catalog === undefined) return [];

        const found = await catalog.search(query);
        signal?.throwIfAborted();

        const tone = this.#tone();

        return found.slice(0, emojiLimit).map((emoji) => asEmoji(pickedEmoji(emoji, tone)));
    }

    #followedAccounts(): Promise<readonly Account[]> {
        this.#followed ??= this.#api.accounts.following(this.#accountId, { limit: followingLimit })
            .then((page) => page.items).catch((error) => {
                this.#followed = undefined;

                throw error;
            });

        return this.#followed;
    }
}
