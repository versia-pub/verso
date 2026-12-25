/**
 * What an emoji picker reads and writes: the skin tone, the recent emoji and the catalog.
 * @module
 */
import type { Client } from "../../api/mod.ts";
import type { KeyValueStore } from "../../session/context.ts";
import { StoredState } from "../../session/stored.svelte.ts";
import type { ToastsState } from "../../ui/toasts.svelte.ts";
import { type Emoji, EmojiCatalog } from "./emoji-catalog.ts";
import { recentEmoji, withRecent } from "./recent-emoji.ts";
import { type SkinTone, skinTone } from "./skin-tone.ts";

type Options = {
    store: KeyValueStore;
    accountId: () => string;
    client: () => Client | undefined;
    /** Told once, the first time the device refuses what is kept. */
    toasts: Pick<ToastsState, "show">;
};

/** The kept emoji choices and the catalog, which a picker reads. */
export class EmojiState {
    readonly #options: Options;
    readonly #tone: StoredState<SkinTone>;
    readonly #recent: StoredState<Emoji[]>;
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
    get recent(): Emoji[] {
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
    use(emoji: Emoji): void {
        this.#keep(() => this.#recent.current = withRecent(this.#recent.current, emoji));
    }

    #keep(write: () => void): void {
        try {
            write();
        } catch {
            if (this.#warned) return;

            this.#warned = true;
            this.#options.toasts.show(
                "Couldn't keep your emoji choices on this device.",
                "error",
            );
        }
    }
}
