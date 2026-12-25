/**
 * The lists of one account.
 * @module
 */
import type { Client, List } from "../../api/mod.ts";
import { LoadTask } from "../../load/task.svelte.ts";
import { ListMembers, type MemberStore } from "./list-members.svelte.ts";

/** One account's lists, in the server's order, which is oldest first. */
export class ListsState {
    #lists = $state.raw<readonly List[]>();
    readonly #members = new Map<string, ListMembers>();
    readonly #client: Pick<Client, "lists">;
    readonly #store: MemberStore;
    /** Loads them. The ones already loaded stay until the answer. */
    readonly task: LoadTask;

    constructor(client: Pick<Client, "lists">, store: MemberStore) {
        this.#client = client;
        this.#store = store;
        this.task = new LoadTask(async () => {
            this.#lists = await client.lists.list();
        });
    }

    get lists(): readonly List[] {
        return this.#lists ?? [];
    }

    /** Whether a load has answered. */
    get loaded(): boolean {
        return this.#lists !== undefined;
    }

    find(id: string): List | undefined {
        return this.lists.find((list) => list.id === id);
    }

    /** Loads until the list `id` is there, at most twice, as the first may join an older request. */
    async lookFor(id: string): Promise<void> {
        await this.task.run();
        if (this.task.status === "ready" && this.find(id) === undefined) await this.task.run();
    }

    /** The members of the list `id`, which its `task` loads. */
    members(id: string): ListMembers {
        let members = this.#members.get(id);
        if (members === undefined) {
            members = new ListMembers(this.#client, this.#store, id);
            this.#members.set(id, members);
        }

        return members;
    }

    /**
     * Gets the lists again, then the members of those of `shown` that are still there. Resolves to
     * the message of what went wrong, if any.
     */
    async refresh(shown: Iterable<string>): Promise<string | undefined> {
        await this.task.run();
        if (this.task.status === "failed") return "Couldn't load your lists";

        const there = [...shown].filter((id) => this.find(id) !== undefined);
        const problems = await Promise.all(there.map((id) => this.members(id).refresh()));

        return problems.find((problem) => problem !== undefined);
    }
}
