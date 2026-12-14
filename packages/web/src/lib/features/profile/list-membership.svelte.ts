/**
 * Which of the viewer's lists an account is in, and changing that.
 * @module
 */
import type { List } from "../../api/mod.ts";

/** The calls that read and change list membership. */
export type ListMembershipApi = {
    readonly lists: () => Promise<readonly List[]>;
    readonly accountLists: (id: string) => Promise<readonly List[]>;
    readonly add: (listId: string, accountId: string) => Promise<unknown>;
    readonly remove: (listId: string, accountId: string) => Promise<unknown>;
};

/** The viewer's lists, and which of them hold one account. */
export class ListMembership {
    readonly #api: ListMembershipApi;
    readonly #accountId: string;
    readonly #pending = new Set<string>();
    #members = $state.raw<ReadonlySet<string>>(new Set());
    #loading = false;

    /** The viewer's lists, in the order the server gives them. */
    lists = $state.raw<readonly List[]>([]);
    phase = $state<"loading" | "ready" | "failed">("loading");

    constructor(api: ListMembershipApi, accountId: string) {
        this.#api = api;
        this.#accountId = accountId;
    }

    /** Whether the account is in the list. */
    has(listId: string): boolean {
        return this.#members.has(listId);
    }

    /** Whether a change to the list is still on its way to the server. */
    pending(listId: string): boolean {
        return this.#pending.has(listId);
    }

    /**
     * Fetches the lists and the ones the account is in, unless that is already under way. Lists
     * already loaded stay shown until the answer replaces them.
     */
    async load(): Promise<void> {
        if (this.#loading) return;

        this.#loading = true;
        if (this.phase !== "ready") this.phase = "loading";
        try {
            const [all, mine] = await Promise.all([
                this.#api.lists(),
                this.#api.accountLists(this.#accountId),
            ]);
            const members = new Set(mine.map(({ id }) => id));

            // A change on its way is newer than what the server just said.
            for (const id of this.#pending) {
                if (this.#members.has(id)) members.add(id);
                else members.delete(id);
            }

            this.lists = all;
            this.#members = members;
            this.phase = "ready";
        } catch {
            this.phase = "failed";
        } finally {
            this.#loading = false;
        }
    }

    /** Flips the account's place in the list at once. Puts it back and rethrows if the server refuses. */
    async toggle(listId: string): Promise<void> {
        if (this.#pending.has(listId)) return;

        const was = this.has(listId);
        this.#pending.add(listId);
        this.#set(listId, !was);
        try {
            await (was
                ? this.#api.remove(listId, this.#accountId)
                : this.#api.add(listId, this.#accountId));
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
