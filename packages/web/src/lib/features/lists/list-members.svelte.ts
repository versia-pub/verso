/**
 * Who is in one list, as far as its first page says.
 * @module
 */
import type { Account, Client } from "../../api/mod.ts";
import { LoadTask } from "../../load/task.svelte.ts";
import type { StoreState } from "../../store/state.svelte.ts";

export type MemberStore = Pick<StoreState, "store" | "account">;

/** How many members are kept. One more is asked for, which says whether there are others. */
const PAGE = 40;

/** A list's members, latest added first. */
export class ListMembers {
    #page = $state.raw<{ readonly ids: readonly string[]; readonly more: boolean }>();
    readonly #store: MemberStore;
    /** Loads them. The ones already loaded stay until the answer. */
    readonly task: LoadTask;

    constructor(client: Pick<Client, "lists">, store: MemberStore, listId: string) {
        this.#store = store;
        this.task = new LoadTask(async () => {
            // The server links an older page after any full one, so the link can't tell.
            const { items } = await client.lists.accounts(listId, { limit: PAGE + 1 });
            for (const account of items) store.store.addAccount(account);
            const ids = items.slice(0, PAGE).map(({ id }) => id);
            this.#page = { ids, more: items.length > PAGE };
        });
    }

    /** Loads them again, and resolves to the message of what went wrong, if any. */
    async refresh(): Promise<string | undefined> {
        await this.task.run();

        return this.task.status === "failed" ? "Couldn't load members" : undefined;
    }

    /** The members as the store has them now, or undefined until a load has answered. */
    get accounts(): readonly Account[] | undefined {
        return this.#page?.ids.flatMap((id) => this.#store.account(id) ?? []);
    }

    /** Whether there are more members than `accounts`. */
    get more(): boolean {
        return this.#page?.more ?? false;
    }
}
