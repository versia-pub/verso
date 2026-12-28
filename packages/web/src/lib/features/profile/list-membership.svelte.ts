/**
 * Which of the viewer's lists an account is in, and changing that.
 * @module
 */
import type { List } from "../../api/mod.ts";
import { LoadTask } from "../../load/task.svelte.ts";
import type { ListsState } from "../lists/lists-state.svelte.ts";

/** The calls that read and change list membership. */
export type ListMembershipApi = {
    readonly accountLists: (id: string) => Promise<readonly List[]>;
    readonly add: (listId: string, accountId: string) => Promise<unknown>;
    readonly remove: (listId: string, accountId: string) => Promise<unknown>;
};

/** The viewer's lists, and which of them hold one account. */
export class ListMembership {
    readonly #api: ListMembershipApi;
    readonly #lists: Pick<ListsState, "lists" | "task">;
    /** The account whose place in the lists this is. */
    readonly accountId: string;
    readonly #pending = new Set<string>();
    /** The lists toggled since the running load began, or still pending then. */
    #touched = new Set<string>();
    /** The lists the account is in, undefined until the server has said. */
    #members = $state.raw<ReadonlySet<string>>();

    /** The status of the load of the lists. */
    readonly task = new LoadTask(() => this.#fetch());

    constructor(
        api: ListMembershipApi,
        lists: Pick<ListsState, "lists" | "task">,
        accountId: string,
    ) {
        this.#api = api;
        this.#lists = lists;
        this.accountId = accountId;
    }

    /** The viewer's lists, or none until a load has answered. */
    get lists(): readonly List[] {
        return this.#members === undefined ? [] : this.#lists.lists;
    }

    /** Whether the account is in the list. */
    has(listId: string): boolean {
        return this.#members?.has(listId) ?? false;
    }

    /** Whether a change to the list is still on its way to the server. */
    pending(listId: string): boolean {
        return this.#pending.has(listId);
    }

    /**
     * Fetches the lists and the ones the account is in, unless that is already under way. Lists
     * already loaded stay shown until the answer replaces them.
     */
    load(): Promise<void> {
        return this.task.run();
    }

    async #fetch(): Promise<void> {
        this.#touched = new Set(this.#pending);
        const [, mine] = await Promise.all([
            this.#loadLists(),
            this.#api.accountLists(this.accountId),
        ]);
        const members = new Set(mine.map(({ id }) => id));

        // The answer may be from before these changes, even the finished ones.
        for (const id of this.#touched) {
            if (this.has(id)) members.add(id);
            else members.delete(id);
        }

        this.#members = members;
    }

    async #loadLists(): Promise<void> {
        await this.#lists.task.run();
        if (this.#lists.task.status === "failed") throw this.#lists.task.error;
    }

    /** Flips the account's place in the list at once. Puts it back and rethrows if the server refuses. */
    async toggle(listId: string): Promise<void> {
        if (this.#pending.has(listId)) return;

        const was = this.has(listId);
        this.#pending.add(listId);
        this.#touched.add(listId);
        this.#set(listId, !was);
        try {
            await (was
                ? this.#api.remove(listId, this.accountId)
                : this.#api.add(listId, this.accountId));
        } catch (error) {
            this.#set(listId, was);
            throw error;
        } finally {
            this.#pending.delete(listId);
        }
    }

    #set(listId: string, member: boolean): void {
        const next = new Set(this.#members);
        if (member) next.add(listId);
        else next.delete(listId);
        this.#members = next;
    }
}
