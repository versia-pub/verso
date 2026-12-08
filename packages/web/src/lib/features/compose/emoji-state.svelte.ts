/**
 * What the composer's emoji picker reads and writes: the skin tone, the recent emoji and the
 * catalog.
 * @module
 */
import type { Client } from "../../api/mod.ts";
import type { KeyValueStore } from "../../session/context.ts";
import { StoredState } from "../../session/stored.svelte.ts";
import { EmojiCatalog } from "./emoji-catalog.ts";
import { recentEmoji, withRecent } from "./recent-emoji.ts";
import { type SkinTone, skinTone } from "./skin-tone.ts";
import type { EmojiSuggestion } from "./suggestions.ts";

type Options = {
    store: KeyValueStore;
    accountId: () => string;
    client: () => Client | undefined;
    /** Called once, the first time the device refuses what is kept. */
    onError: () => void;
};

/** The emoji picker's state for one composer. */
export class EmojiState {
    readonly #options: Options;
    readonly #tone: StoredState<SkinTone>;
    readonly #recent: StoredState<EmojiSuggestion[]>;
    #warned = false;

    /** The emoji of the client's instance, once there is a client. */
    readonly catalog: EmojiCatalog | undefined;

    constructor(options: Options) {
        this.#options = options;
        this.#tone = new StoredState(skinTone(options.store));
        this.#recent = $derived(
            new StoredState(recentEmoji(options.store, options.accountId())),
        );
        this.catalog = $derived.by(() => {
            const client = options.client();

            return client && new EmojiCatalog(client);
        });
    }

    /** The emoji the account used last, the latest first, none if the device won't say. */
    get recent(): EmojiSuggestion[] {
        try {
            return this.#recent.current;
        } catch {
            return [];
        }
    }

    /** The skin tone the picker applies. */
    get tone(): SkinTone {
        try {
            return this.#tone.current;
        } catch {
            return "default";
        }
    }

    /** Keeps `tone` on this device. */
    setTone(tone: SkinTone): void {
        this.#keep(() => this.#tone.current = tone);
    }

    /** Puts `emoji` first among the recent ones. */
    use(emoji: EmojiSuggestion): void {
        this.#keep(() => this.#recent.current = withRecent(this.#recent.current, emoji));
    }

    #keep(write: () => void): void {
        try {
            write();
        } catch {
            if (this.#warned) return;

            this.#warned = true;
            this.#options.onError();
        }
    }
}
