/**
 * Dev overrides of accounts and posts in the store, written again whenever fresh data replaces them.
 * @module
 */
import type { Account, Status } from "../api/mod.ts";
import { accountKey, statusKey } from "../store/keys.ts";
import type { Store } from "../store/store.ts";
import { EXCLUSIVE, type OverrideState, patchAccount, patchStatus } from "./override-patches.ts";

/** The part of the store that overrides use. */
export type OverrideStore = Pick<
    Store,
    "account" | "status" | "missing" | "addAccount" | "addStatus" | "removeStatus" | "listen"
>;

/** Gets the real account or status from the server. */
export type OverrideFetchers = {
    readonly account: (id: string) => Promise<Account>;
    readonly status: (id: string) => Promise<Status>;
};

/** What overrides need from outside the store. */
export type OverrideOptions = {
    readonly store: OverrideStore;
    readonly fetchers: OverrideFetchers;
    /** The viewer's own account. */
    readonly me: () => Account | undefined;
    /** Makes the address of a background picture, once. */
    readonly makeBackground: () => string;
    /** Frees the address that `makeBackground` made. */
    readonly revokeBackground: (url: string) => void;
};

/** The account or post that states are forced on. */
export type OverrideTarget = { readonly kind: "account" | "status"; readonly id: string };

type Entry = {
    readonly target: OverrideTarget;
    readonly states: Set<OverrideState>;
    /** The id of the post's parent, kept for when the post is gone. */
    parentId?: string;
    unlisten: (() => void)[];
};

const none: ReadonlySet<OverrideState> = new Set();

const keyOf = ({ kind, id }: OverrideTarget): string =>
    kind === "account" ? accountKey(id) : statusKey(id);

/** The states forced on each account and post, which stay until reset or until the page reloads. */
export class Overrides {
    readonly #options: OverrideOptions;
    readonly #entries = new Map<string, Entry>();
    #version = $state(0);
    #background: string | undefined;

    constructor(options: OverrideOptions) {
        this.#options = options;
    }

    /** The states forced on `target`. */
    active(target: OverrideTarget): ReadonlySet<OverrideState> {
        void this.#version;

        return this.#entries.get(keyOf(target))?.states ?? none;
    }

    /** The id of the parent of the post `id`, once it has been seen, or undefined if it has none. */
    parentOf(id: string): string | undefined {
        void this.#version;

        return this.#entries.get(statusKey(id))?.parentId;
    }

    /**
     * Forces `state` on `target`, or lifts it by getting the real data again. It has no effect on
     * a deleted parent when the post has no parent.
     */
    async toggle(target: OverrideTarget, state: OverrideState): Promise<void> {
        const entry = this.#entries.get(keyOf(target)) ??
            { target, states: new Set(), unlisten: [] };

        if (entry.states.delete(state)) {
            const id = state === "deleted_parent" ? entry.parentId : target.id;
            this.#sync(entry);
            if (id !== undefined) await this.#refetch(target.kind, id);

            return;
        }

        if (state === "deleted_parent") {
            entry.parentId ??= this.#options.store.status(target.id)?.in_reply_to_id ?? undefined;
        }

        const replaced = EXCLUSIVE[state];
        if (replaced !== undefined) entry.states.delete(replaced);
        if (state !== "deleted_parent" || entry.parentId !== undefined) entry.states.add(state);

        this.#sync(entry);
        this.#apply(entry);
    }

    /** Lifts every state on `target`, and gets its real data again. */
    async reset(target: OverrideTarget): Promise<void> {
        const entry = this.#entries.get(keyOf(target));
        const ids = [target.id];
        if (entry?.states.has("deleted_parent") && entry.parentId !== undefined) {
            ids.push(entry.parentId);
        }

        if (entry !== undefined) {
            entry.states.clear();
            this.#sync(entry);
        }

        await Promise.all(ids.map((id) => this.#refetch(target.kind, id)));
    }

    /** Stops listening, forgets every entry and frees the background picture. */
    dispose(): void {
        for (const entry of this.#entries.values()) {
            for (const stop of entry.unlisten) stop();
        }

        this.#entries.clear();
        this.#version++;

        if (this.#background !== undefined) this.#options.revokeBackground(this.#background);
        this.#background = undefined;
    }

    /** Listens for what replaces the entry's data, or forgets the entry when it has no states. */
    #sync(entry: Entry): void {
        for (const stop of entry.unlisten) stop();
        entry.unlisten = [];

        const { store } = this.#options;
        const key = keyOf(entry.target);

        if (entry.states.size === 0) {
            this.#entries.delete(key);
        } else {
            this.#entries.set(key, entry);
            entry.unlisten.push(store.listen(key, () => this.#apply(entry)));
            if (entry.states.has("deleted_parent") && entry.parentId !== undefined) {
                entry.unlisten.push(
                    store.listen(statusKey(entry.parentId), () => this.#apply(entry)),
                );
            }
        }

        this.#version++;
    }

    /** Writes the entry's states into the store. */
    #apply(entry: Entry): void {
        const { store } = this.#options;
        const { target, states } = entry;

        if (target.kind === "account") {
            const account = store.account(target.id);
            if (account === undefined) return;

            store.addAccount(patchAccount(account, states, {
                me: this.#options.me(),
                background: () => (this.#background ??= this.#options.makeBackground()),
            }));

            return;
        }

        const status = store.status(target.id);
        if (status !== undefined) entry.parentId = status.in_reply_to_id ?? undefined;

        if (states.has("deleted_post")) this.#remove(target.id);
        else if (status !== undefined) store.addStatus(patchStatus(status, states));

        if (states.has("deleted_parent") && entry.parentId !== undefined) {
            this.#remove(entry.parentId);
        }
    }

    #remove(id: string): void {
        const { store } = this.#options;
        if (store.status(id) === undefined && store.missing(id)) return;

        store.removeStatus(id);
    }

    async #refetch(kind: OverrideTarget["kind"], id: string): Promise<void> {
        const { store, fetchers } = this.#options;

        if (kind === "account") store.addAccount(await fetchers.account(id));
        else store.addStatus(await fetchers.status(id));
    }
}
