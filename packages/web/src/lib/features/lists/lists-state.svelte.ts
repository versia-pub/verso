/**
 * The lists of one account.
 * @module
 */
import type { Client, List, ListCreate, ListUpdate } from "../../api/mod.ts";
import { ifFound } from "../../errors.ts";
import { LoadTask } from "../../load/task.svelte.ts";
import { Changes } from "./changes.ts";
import { ListMembers, type MemberStore } from "./list-members.svelte.ts";

/** A list's updates that have no answer yet, over what the server last confirmed. */
type Unanswered = { confirmed: List | undefined; readonly waiting: ListUpdate[] };

/** What `list` has in the fields that `changes` names. */
const fieldsOf = (list: List, changes: ListUpdate): Partial<List> =>
    Object.fromEntries(Object.keys(changes).map((key) => [key, list[key as keyof List]]));

/** One account's lists, in the server's order, which is oldest first. */
export class ListsState {
    #lists = $state.raw<readonly List[]>();
    readonly #members = new Map<string, ListMembers>();
    readonly #updates = new Map<string, Unanswered>();
    readonly #turns = new Map<string, Promise<void>>();
    readonly #changes = new Changes();
    readonly #client: Pick<Client, "lists">;
    readonly #store: MemberStore;
    /** Loads them. The ones already loaded stay until the answer. */
    readonly task: LoadTask;

    constructor(client: Pick<Client, "lists">, store: MemberStore) {
        this.#client = client;
        this.#store = store;
        this.task = new LoadTask(() =>
            this.#changes.load(() => client.lists.list(), (lists) => this.#lists = lists)
        );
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

    /** Makes a list and resolves to it. */
    create(list: ListCreate): Promise<List> {
        return this.#changes.run(async () => {
            const made = await this.#client.lists.create(list);
            this.#lists = this.#lists?.concat(made);

            return made;
        });
    }

    /** Shows `changes` at once, then asks for them. Puts back what is refused and rethrows. */
    update(id: string, changes: ListUpdate): Promise<void> {
        const updates = this.#updates.get(id) ?? { confirmed: this.find(id), waiting: [] };
        this.#updates.set(id, updates);
        updates.waiting.push(changes);
        this.#show(id, updates);

        return this.#changes.run(() =>
            this.#inTurn(id, async () => {
                try {
                    const answer = await this.#client.lists.update(id, changes);
                    updates.confirmed &&= { ...updates.confirmed, ...fieldsOf(answer, changes) };
                } finally {
                    updates.waiting.shift();
                    this.#show(id, updates);
                    if (updates.waiting.length === 0) this.#updates.delete(id);
                }
            })
        );
    }

    /** Deletes the list `id`, which may be gone already, and drops it and its members. */
    remove(id: string): Promise<void> {
        return this.#changes.run(() =>
            this.#inTurn(id, async () => {
                await ifFound(this.#client.lists.delete(id));
                this.#lists = this.#lists?.filter((list) => list.id !== id);
                this.#members.delete(id);
            })
        );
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

    /** Runs `send` once everything sent before it for the list `id` has answered. */
    #inTurn(id: string, send: () => Promise<void>): Promise<void> {
        const turn = (this.#turns.get(id) ?? Promise.resolve()).then(send, send);
        this.#turns.set(id, turn);

        return turn;
    }

    #show(id: string, { confirmed, waiting }: Unanswered): void {
        if (confirmed === undefined) return;

        const shown = waiting.reduce<List>((list, changes) => ({ ...list, ...changes }), confirmed);
        this.#lists = this.#lists?.map((list) => list.id === id ? shown : list);
    }
}
