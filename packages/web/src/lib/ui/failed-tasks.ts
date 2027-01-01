/**
 * The things that failed and can be tried again, and which toast stands for them.
 * @module
 */
import { isUnanswered } from "../errors.ts";

/** Something a person did, as told when it fails. */
export type Task = {
    /** What failed, to follow "Couldn't": "like the post". */
    readonly what: string;
    /** What it was done to, like a post's id. */
    readonly id?: string;
    /** `what` for several of them: "like 3 posts". Without it the toast doesn't say how many. */
    readonly many?: (count: number) => string;
};

/** How a toast of failed tasks is to look. */
export type TaskToast = {
    readonly message: string;
    readonly icon?: "offline";
    readonly action: { readonly label: string; readonly busy: boolean };
};

/** What the failed tasks need of the toasts. */
export type Board = {
    /** Shows `message` as an error. Gives its id. */
    readonly show: (message: string) => number;
    /** Changes how the toast `id` looks and what its button does. */
    readonly change: (id: number, toast: TaskToast, press: () => void) => void;
    readonly remove: (id: number) => void;
    /** Reads `text` out, as a screen reader isn't told of a button that changes. */
    readonly announce: (text: string) => void;
};

type Run = () => Promise<unknown> | undefined;

type Entry = Task & { readonly run: Run };

/** The entries behind one toast. */
type Group = {
    /** The `what` they share, or `CONNECTION`. */
    readonly key: string;
    readonly entries: Map<string, Entry>;
    /** Whether `unreached()` put it up, so it can be there with no entry. */
    raised: boolean;
    toast?: number;
    busy: boolean;
    dismissed: boolean;
};

/** The group of the tasks the server gave no answer to. No task's `what` is empty. */
const CONNECTION = "";

const sentence = (what: string): string => `Couldn’t ${what}.`;

/** Which entry of the group `key` a task takes the place of. */
const slotOf = (key: string, { what, id }: Task): string =>
    key === CONNECTION ? JSON.stringify([what, id]) : id ?? "";

/** Runs tasks, and keeps those that fail until they work, are dismissed or are forgotten. */
export class FailedTasks {
    readonly #board: Board;
    readonly #server: () => string;
    readonly #reconnect: (() => Promise<boolean>) | undefined;
    readonly #groups = new Map<string, Group>();
    /** Moves on when the account changes, as a Retry would act as the account that is current. */
    #epoch = 0;

    constructor(board: Board, server: () => string, reconnect?: () => Promise<boolean>) {
        this.#board = board;
        this.#server = server;
        this.#reconnect = reconnect;
    }

    async act(run: Run, task: string | Task): Promise<boolean> {
        const entry = { ...(typeof task === "string" ? { what: task } : task), run };
        const epoch = this.#epoch;

        try {
            // No await before this: a browser only lets a click write to the clipboard.
            await run();
        } catch (thrown) {
            if (epoch === this.#epoch) this.#add(entry, isUnanswered(thrown));
            else this.#board.show(sentence(entry.what));

            return false;
        }

        if (epoch === this.#epoch) this.#clear(entry);

        return true;
    }

    unreached(): void {
        const group = this.#groups.get(CONNECTION);
        if (group === undefined) this.#put(this.#open(CONNECTION, true));
        else group.raised = true;
    }

    reached(): void {
        const group = this.#groups.get(CONNECTION);
        // A Retry that is running decides by itself.
        if (group === undefined || group.busy) return;

        // The server is back, but what failed wasn't done, so each gets a toast of its own.
        this.#drop(group);
        for (const entry of group.entries.values()) this.#add(entry, false);
    }

    forget(): void {
        this.#epoch++;

        for (const group of this.#groups.values()) {
            group.entries.clear();
            if (group.raised) this.#put(group);
            else this.#drop(group);
        }
    }

    /** Takes it that the toast `id` was dismissed, so what still fails of it isn't told again. */
    dismissed(id: number): void {
        const group = this.#groupOf(id);
        if (group === undefined) return;

        this.#groups.delete(group.key);
        group.dismissed = true;
    }

    /** Whether the toast `id` is of failed tasks or the connection. */
    owns(id: number): boolean {
        return this.#groupOf(id) !== undefined;
    }

    #groupOf(id: number): Group | undefined {
        return [...this.#groups.values()].find(({ toast }) => toast === id);
    }

    #open(key: string, raised: boolean): Group {
        const group: Group = { key, entries: new Map(), raised, busy: false, dismissed: false };
        this.#groups.set(key, group);

        return group;
    }

    #add(entry: Entry, unanswered: boolean): void {
        const key = unanswered ? CONNECTION : entry.what;
        // It is in one toast at a time, the one for how it failed last.
        this.#clear(entry, key);
        const group = this.#groups.get(key) ?? this.#open(key, false);

        group.entries.set(slotOf(key, entry), entry);
        this.#put(group);
    }

    /** Shows the group's toast, or brings it up to date. Gives its message. */
    #put(group: Group): string {
        const offline = group.key === CONNECTION;
        const [first] = group.entries.values();
        const count = group.entries.size;
        const message = offline
            ? `Can’t reach ${this.#server()}.`
            : sentence(count > 1 && first?.many ? first.many(count) : group.key);

        group.toast ??= this.#board.show(message);
        this.#board.change(group.toast, {
            message,
            icon: offline ? "offline" : undefined,
            action: { label: group.busy ? "Retrying…" : "Retry", busy: group.busy },
        }, () => this.#retry(group));

        return message;
    }

    #drop(group: Group): void {
        // Out of the map first, so its removal doesn't count as a dismissal.
        this.#groups.delete(group.key);
        if (group.toast !== undefined) this.#board.remove(group.toast);
    }

    #take(group: Group, slot: string): void {
        group.entries.delete(slot);
        if (this.#groups.get(group.key) !== group) return;

        // The connection toast can also be waiting for the server itself.
        const waits = group.key === CONNECTION && (group.busy || group.raised);
        if (group.entries.size === 0 && !waits) this.#drop(group);
        else this.#put(group);
    }

    /** Takes the failures of `task` out of every group but `keep`. */
    #clear({ what, id }: Task, keep?: string): void {
        for (const group of this.#groups.values()) {
            if (group.key === keep) continue;

            for (const [slot, entry] of group.entries) {
                if (entry.what === what && entry.id === id) this.#take(group, slot);
            }
        }
    }

    #retry(group: Group): void {
        if (group.busy) return;

        group.busy = true;
        this.#put(group);
        this.#board.announce("Retrying…");

        const runs = [...group.entries].map(([slot, entry]) => this.#again(group, slot, entry));
        // A check that fails leaves the toast, which says so.
        const reached = group.key === CONNECTION
            ? this.#reconnect?.().catch(() => false)
            : undefined;

        void Promise.all([reached ?? true, ...runs]).then(([answered]) => {
            group.busy = false;
            if (this.#groups.get(group.key) !== group) return;

            if (answered && group.entries.size === 0) this.#drop(group);
            else this.#board.announce(this.#put(group));
        });
    }

    async #again(group: Group, slot: string, entry: Entry): Promise<void> {
        const epoch = this.#epoch;
        // A newer failure of the same thing, or doing it by hand, takes the entry's place.
        const current = (): boolean => group.entries.get(slot) === entry;

        try {
            await entry.run();
        } catch (thrown) {
            if (group.dismissed) return;

            const unanswered = isUnanswered(thrown);
            if (epoch !== this.#epoch) {
                this.#board.show(sentence(entry.what));
            } else if (current()) {
                const shown = this.#groups.get(group.key) === group;
                if (shown && unanswered === (group.key === CONNECTION)) return;

                this.#take(group, slot);
                this.#add(entry, unanswered);
            }

            return;
        }

        if (current()) this.#take(group, slot);
    }
}
