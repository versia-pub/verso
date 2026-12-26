/**
 * Who is in one list, and changing that.
 * @module
 */
import { SvelteMap } from "svelte/reactivity";
import type { Account, Client } from "../../api/mod.ts";
import { LoadTask } from "../../load/task.svelte.ts";
import type { StoreState } from "../../store/state.svelte.ts";
import { Changes } from "./changes.ts";

export type MemberStore = Pick<StoreState, "store" | "account">;

/** How many members the first page keeps. One more is asked for, which says whether there are others. */
const PAGE = 40;

/** The ids of the members held, and whether they are every member. */
type Held = { readonly ids: readonly string[]; readonly complete: boolean };

/** A list's members, latest added first. */
export class ListMembers {
    #held = $state.raw<Held>();
    readonly #pending = new SvelteMap<string, "add" | "remove">();
    readonly #changes = new Changes();
    readonly #client: Pick<Client, "lists">;
    readonly #store: MemberStore;
    readonly #listId: string;
    /** How many times members were asked for, and which of those requests is shown. */
    #asked = 0;
    #shown = 0;
    /** Loads the first page of them. The ones already loaded stay until the answer. */
    readonly task: LoadTask;
    /** Loads every one of them. */
    readonly all: LoadTask;

    constructor(client: Pick<Client, "lists">, store: MemberStore, listId: string) {
        this.#client = client;
        this.#store = store;
        this.#listId = listId;
        this.task = new LoadTask(() => this.#load(PAGE + 1));
        // The server takes 0 for no limit.
        this.all = new LoadTask(() => this.#load(0));
    }

    /** Loads the first page again, and resolves to the message of what went wrong, if any. */
    async refresh(): Promise<string | undefined> {
        await this.task.run();

        return this.task.status === "failed" ? "Couldn't load members" : undefined;
    }

    /** The members as the store has them now, or undefined until a load has answered. */
    get accounts(): readonly Account[] | undefined {
        return this.#ids?.flatMap((id) => this.#store.account(id) ?? []);
    }

    /** Whether `accounts` is every member. */
    get complete(): boolean {
        return this.#held?.complete ?? false;
    }

    /** Whether there are more members than `accounts`. */
    get more(): boolean {
        return this.#held?.complete === false;
    }

    /** Whether the account is among `accounts`. */
    has(id: string): boolean {
        return this.#ids?.includes(id) ?? false;
    }

    /** Whether a change to the account is still on its way to the server. */
    pending(id: string): boolean {
        return this.#pending.has(id);
    }

    /** Adds the account at once. Takes it out again and rethrows if the server refuses. */
    async add(account: Account): Promise<void> {
        const { id } = account;
        if (this.#pending.has(id) || this.has(id)) return;

        this.#store.store.addAccount(account);
        this.#pending.set(id, "add");
        this.#change((ids) => [id, ...ids]);

        await this.#changes.run(async () => {
            try {
                await this.#client.lists.addAccounts(this.#listId, [id]);
            } catch (error) {
                this.#change((ids) => ids.filter((other) => other !== id));
                throw error;
            } finally {
                this.#pending.delete(id);
            }
        });
    }

    /** Removes the account at once. Puts it back and rethrows if the server refuses. */
    async remove(id: string): Promise<void> {
        if (this.#pending.has(id)) return;

        // Hidden while pending, so that a refusal shows it again in its place.
        this.#pending.set(id, "remove");

        await this.#changes.run(async () => {
            try {
                await this.#client.lists.removeAccounts(this.#listId, [id]);
                this.#change((ids) => ids.filter((other) => other !== id));
            } finally {
                this.#pending.delete(id);
            }
        });
    }

    get #ids(): readonly string[] | undefined {
        return this.#held?.ids.filter((id) => this.#pending.get(id) !== "remove");
    }

    #change(change: (ids: readonly string[]) => readonly string[]): void {
        if (this.#held !== undefined) {
            this.#held = { ...this.#held, ids: change(this.#held.ids) };
        }
    }

    #load(limit: number): Promise<void> {
        const asked = ++this.#asked;

        return this.#changes.load(async () => {
            // The server links an older page after any full one, so the link can't tell.
            const { items } = await this.#client.lists.accounts(this.#listId, { limit });

            return items;
        }, (items) => {
            if (asked < this.#shown) return;

            this.#shown = asked;
            for (const account of items) this.#store.store.addAccount(account);
            const kept = limit === 0 ? items : items.slice(0, PAGE);
            const complete = kept.length === items.length;
            this.#held = { ids: kept.map(({ id }) => id), complete };
        });
    }
}
