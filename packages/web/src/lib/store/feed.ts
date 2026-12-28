/**
 * An ordered list of status ids or notification group keys, newest first, that grows from both
 * ends.
 * @module
 */
import type { PageQuery } from "../api/mod.ts";
import { messageOf } from "../errors.ts";

/** Gets a page of the list, adds what it got to the store and gives the ids, newest first. */
export type LoadIds = (query: PageQuery) => Promise<readonly string[]>;

/** How many pages `catchUp` gets before it gives up and marks the feed stale. */
const CATCH_UP_PAGES = 5;

const unique = (ids: readonly string[]): readonly string[] => [...new Set(ids)];

/** What the ids of a feed are of. */
export type FeedKind = "status" | "group";

/** The paging cursors of an id, for a feed whose ids aren't the ids that the server pages by. */
export type Cursors = {
    /** The `max_id` that asks for the page older than `id`. */
    readonly older: (id: string) => string;
    /** The `min_id` that asks for the page newer than `id`. */
    readonly newer: (id: string) => string;
};

const IDENTITY: Cursors = { older: (id) => id, newer: (id) => id };

/** The ids of a feed, with what is loading, incoming or missed. Every change calls `changed`. */
export class Feed {
    #ids: readonly string[] = [];
    #incoming: readonly string[] = [];
    #loading = false;
    #done = false;
    #error: string | undefined;
    #stale = false;
    /** Whether the newest page has ever been loaded. */
    #loaded = false;
    #settled = false;
    #cached = false;
    /** The ids that keep their place but aren't shown, with the accounts that `hide` was called for. */
    readonly #hidden = new Map<string, Set<string>>();
    /** What is left of a list without them, until they change. */
    #visible = new WeakMap<readonly string[], readonly string[]>();
    /** Counts the loads of the newest page, so a result that a later one replaced is dropped. */
    #epoch = 0;
    /** The running load of the newest page, which resolves to the message of its failure. */
    #newest: Promise<string | undefined> | undefined;
    /** What was added since the newest page was asked for, which may lack it. */
    #pushed: Set<string> | undefined;
    #older: Promise<void> | undefined;
    /** The last id of the last page, which the next older page is asked from while it is shown. */
    #tail: string | undefined;

    constructor(
        readonly kind: FeedKind,
        private readonly loadIds: LoadIds,
        private readonly changed: () => void,
        private readonly cursors: Cursors = IDENTITY,
        /** Whether an id that comes again moves to the front, as a group with a new notification does. */
        private readonly requeues: boolean = kind === "group",
    ) {}

    /** What is shown, newest first. */
    get ids(): readonly string[] {
        return this.#visibleOf(this.#ids);
    }

    /** What arrived live and isn't shown yet, newest first. */
    get incoming(): readonly string[] {
        return this.#visibleOf(this.#incoming);
    }

    get loading(): boolean {
        return this.#loading;
    }

    /** Whether there is no older page. */
    get done(): boolean {
        return this.#done;
    }

    /** Whether the newest page has ever been shown, from the server or as saved. */
    get loaded(): boolean {
        return this.#loaded;
    }

    /** Whether a load of the newest page has ever finished, failed or not. */
    get settled(): boolean {
        return this.#settled;
    }

    /** The message of the last failure, until the next load starts. */
    get error(): string | undefined {
        return this.#error;
    }

    /** Whether to load the newest page again, as the feed has missed too much to catch up. */
    get stale(): boolean {
        return this.#stale;
    }

    /** Whether what is shown is only what was saved, as the server hasn't answered yet. */
    get cached(): boolean {
        return this.#cached;
    }

    /** Whether `seed` would show what it is given. */
    get seedable(): boolean {
        return !this.#loaded && this.#ids.length === 0 && this.#newest === undefined &&
            this.#older === undefined;
    }

    /** Shows the ids saved by an earlier launch, on a feed that has never loaded. */
    seed(ids: readonly string[]): void {
        if (!this.seedable) return;

        this.#ids = unique(ids);
        this.#incoming = this.#incoming.filter((id) => !this.#ids.includes(id));
        this.#loaded = true;
        this.#settled = true;
        this.#cached = true;
        this.changed();
    }

    /** Replaces what is shown with the newest page, and drops any older page being loaded. */
    async loadNewest(): Promise<void> {
        await this.#startNewest(false);
    }

    /**
     * Gets the newest page without setting `loading` or `error`, and keeps the older ids if the
     * page meets them. Resolves to the message of what went wrong, and never rejects.
     */
    refresh(): Promise<string | undefined> {
        // Joins `loadNewest`, but not another refresh, which may be one that hangs.
        const joined = this.#loading ? this.#newest : undefined;

        return joined ?? this.#startNewest(true);
    }

    #startNewest(quiet: boolean): Promise<string | undefined> {
        const epoch = ++this.#epoch;
        this.#older = undefined;

        const newest = this.#loadNewest(epoch, quiet).finally(() => {
            if (this.#newest === newest) this.#newest = undefined;
        });
        this.#newest = newest;

        return newest;
    }

    async #loadNewest(epoch: number, quiet: boolean): Promise<string | undefined> {
        if (!quiet) {
            this.#begin();
        } else if (this.#loading) {
            // The older load that this one drops returns without clearing it.
            this.#loading = false;
            this.changed();
        }
        this.#pushed = new Set();
        let failure: string | undefined;

        try {
            const page = unique(await this.#load({}));
            if (epoch !== this.#epoch) return;

            this.#apply(page, quiet);
        } catch (error) {
            if (epoch !== this.#epoch) return;

            failure = messageOf(error);
            if (!quiet) this.#error = failure;
        }

        this.#pushed = undefined;
        this.#settled = true;
        this.#loading = false;
        this.changed();

        return failure;
    }

    /** Takes in the newest page, and with `keep` holds on to the older ids if the page meets them. */
    #apply(page: readonly string[], keep: boolean): void {
        const { requeues } = this;
        // A list at its top shows what is pushed at once, so it may be in either.
        const held = unique([...this.#incoming, ...this.#ids]);
        const unseen = held.filter((id) =>
            this.#pushed?.has(id) && (requeues ? page[0] !== id : !page.includes(id))
        );
        const last = page.at(-1);
        // Where places move, a meeting point proves nothing.
        // A stale feed can have a gap above the meeting point, and one just pushed a gap below it.
        const meets = keep && !requeues && !this.#stale && last !== undefined &&
            this.#ids.includes(last) && !this.#pushed?.has(last);

        if (meets) {
            const start = page.findIndex((id) => this.#ids.includes(id));
            const older = this.#ids.slice(this.#ids.indexOf(last) + 1);
            this.#incoming = [...unseen, ...page.slice(0, start)];
            this.#ids = unique([...page.slice(start), ...older]);
        } else {
            this.#incoming = unseen;
            this.#ids = page;
            this.#tail = last;
            this.#done = last === undefined;
        }

        this.#loaded = true;
        this.#cached = false;
        this.#stale = false;
        this.#error = undefined;
    }

    /**
     * Adds the page older than the last id. A call while one is running joins it. A call while the
     * newest page loads waits for it and then asks from the new last id; if the newest page is
     * loaded again meanwhile, it does nothing.
     */
    loadOlder(): Promise<void> {
        if (this.#done) return Promise.resolve();
        if (this.#older !== undefined) return this.#older;

        const older: Promise<void> = this.#waitThenLoadOlder().finally(() => {
            if (this.#older === older) this.#older = undefined;
        });
        this.#older = older;

        return older;
    }

    async #waitThenLoadOlder(): Promise<void> {
        if (this.#newest !== undefined) {
            const epoch = this.#epoch;
            await this.#newest;
            if (epoch !== this.#epoch) return;
        }

        await this.#loadOlder();
    }

    /**
     * Shows `id`, which arrived live, once `showIncoming` is called. A group that is shown already
     * is queued too, to move to the front, unless it is there.
     */
    push(id: string): void {
        const known = this.requeues
            ? this.#incoming.length === 0 && this.#ids[0] === id
            : this.#ids.includes(id) || this.#incoming.includes(id);
        if (known) return;

        this.#pushed?.add(id);
        this.#incoming = [id, ...this.#incoming.filter((incoming) => incoming !== id)];
        this.changed();
    }

    /** Shows `id` at the front now, for a status the viewer just posted. */
    prepend(id: string): void {
        if (this.#ids.includes(id)) return;

        this.#pushed?.add(id);
        this.#ids = [id, ...this.#ids];
        this.#incoming = this.#incoming.filter((incoming) => incoming !== id);
        this.changed();
    }

    /** Moves what arrived live to the front of what is shown. */
    showIncoming(): void {
        if (this.#incoming.length === 0) return;

        this.#ids = unique([...this.#incoming, ...this.#ids]);
        this.#incoming = [];
        this.changed();
    }

    /**
     * Gets what came after the newest known id while the feed wasn't subscribed, as incoming. It
     * marks the feed stale if that fails or takes more than a few pages. A feed that was loaded and
     * is empty gets its newest page, one whose first load failed loads again, and one that was never
     * loaded does nothing.
     */
    async catchUp(): Promise<void> {
        // A page being loaded may lack what came between it and what was pushed since.
        const pushed = this.#pushed;
        const idle = this.#newest === undefined ? this.#incoming : undefined;
        await this.#newest;
        if (!this.#loaded) {
            if (this.#error !== undefined) await this.loadNewest();
            return;
        }

        // Saved statuses may have been edited or deleted, which paging by `min_id` wouldn't show.
        if (this.#cached) return await this.refreshCached();

        const known = this.#incoming.findIndex((id) => !pushed?.has(id));
        const before = idle ?? (known === -1 ? [] : this.#incoming.slice(known));
        const epoch = this.#epoch;
        const first = before[0] ?? this.#ids[0];
        let missed: readonly string[] = [];
        this.#error = undefined;

        try {
            if (first === undefined) {
                missed = await this.#load({});
                if (epoch !== this.#epoch) return;

                if (missed.length > 0) this.#done = false;
            }

            let newest = first;
            let pages = 0;
            while (newest !== undefined) {
                if (pages++ === CATCH_UP_PAGES) {
                    this.#stale = true;
                    this.changed();
                    return;
                }

                const page = await this.#load({ min_id: this.cursors.newer(newest) });
                if (epoch !== this.#epoch) return;

                newest = page[0];
                missed = [...page, ...missed];
            }
        } catch {
            if (epoch !== this.#epoch) return;

            // Reloading gets what was missed, which loading older pages again wouldn't.
            this.#stale = true;
            this.changed();
            return;
        }

        // What came again is shown again at the front, like a group with new notifications.
        const listed = new Set(this.requeues ? [] : [...this.#ids, ...this.#incoming]);
        this.#incoming = unique([
            ...this.#incoming.filter((id) => !before.includes(id)),
            ...missed.filter((id) => !listed.has(id)),
            ...this.#incoming,
        ]);
        this.changed();
    }

    /** Replaces what is only saved with the newest page, and marks the feed stale if that fails. */
    async refreshCached(): Promise<void> {
        await this.#newest;
        if (!this.#cached) return;

        await this.refresh();
        // A newer load may have replaced that one, so its outcome is the one that counts.
        while (this.#newest !== undefined) await this.#newest;

        if (this.#cached) this.markStale();
    }

    /** Marks the feed as needing its newest page loaded again. */
    markStale(): void {
        if (this.#stale) return;

        this.#stale = true;
        this.changed();
    }

    /** Drops `ids` from what is shown and from what is incoming. */
    remove(ids: readonly string[]): void {
        const dropped = new Set(ids);
        const shown = this.#ids.filter((id) => !dropped.has(id));
        const incoming = this.#incoming.filter((id) => !dropped.has(id));
        if (shown.length === this.#ids.length && incoming.length === this.#incoming.length) return;

        this.#ids = shown;
        this.#incoming = incoming;
        this.changed();
    }

    /** Stops showing the ids that `test` is true for, until `show` is called for `account` too. */
    hide(account: string, test: (id: string) => boolean): void {
        const ids = [...this.#ids, ...this.#incoming].filter(test);
        if (ids.length === 0) return;

        for (const id of ids) {
            this.#hidden.set(id, (this.#hidden.get(id) ?? new Set()).add(account));
        }

        this.#hiddenChanged();
    }

    /** Shows what was hidden for `account` where it was, unless it is hidden for another. */
    show(account: string): void {
        if (this.#hidden.size === 0) return;

        for (const [id, accounts] of this.#hidden) {
            accounts.delete(account);
            if (accounts.size === 0) this.#hidden.delete(id);
        }

        this.#hiddenChanged();
    }

    #hiddenChanged(): void {
        this.#visible = new WeakMap();
        this.changed();
    }

    #visibleOf(list: readonly string[]): readonly string[] {
        if (this.#hidden.size === 0) return list;

        const visible = this.#visible.get(list) ?? list.filter((id) => !this.#hidden.has(id));
        this.#visible.set(list, visible);

        return visible;
    }

    /** Gets a page. What the server sends is shown, as a mute can have run out. */
    async #load(query: PageQuery): Promise<readonly string[]> {
        const page = await this.loadIds(query);
        for (const id of page) this.#hidden.delete(id);
        this.#visible = new WeakMap();

        return page;
    }

    async #loadOlder(): Promise<void> {
        const epoch = this.#epoch;
        this.#begin();

        try {
            // A page of groups can hold only groups already shown, so the last shown isn't enough.
            const last = this.#tail !== undefined && this.#ids.includes(this.#tail)
                ? this.#tail
                : this.#ids.at(-1);
            const page = await this.#load(
                last === undefined ? {} : { max_id: this.cursors.older(last) },
            );
            if (epoch !== this.#epoch) return;

            this.#ids = unique([...this.#ids, ...page]);
            this.#tail = page.at(-1) ?? this.#tail;
            this.#done = page.length === 0;
        } catch (error) {
            if (epoch !== this.#epoch) return;

            this.#error = messageOf(error);
        }

        this.#loading = false;
        this.changed();
    }

    #begin(): void {
        this.#loading = true;
        this.#error = undefined;
        this.changed();
    }
}
