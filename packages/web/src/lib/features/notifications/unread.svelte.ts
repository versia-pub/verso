/**
 * Which notifications the viewer hasn't read: the notifications marker, which the server keeps so
 * that every client agrees, and the count of unread groups.
 * @module
 */
import type { NotificationType } from "../../api/mod.ts";
import { messageOf } from "../../errors.ts";
import { GROUPED_TYPES } from "../../store/groups.ts";

/** What `Unread` works with, which a `Client`'s methods fit. */
export type UnreadContext = {
    readonly markers: {
        get(
            timelines: readonly ["notifications"],
        ): Promise<{ readonly notifications?: { readonly last_read_id: string } | undefined }>;
        set(
            changes: { readonly notifications: { readonly last_read_id: string } },
        ): Promise<unknown>;
    };
    readonly unreadCount: (query: {
        readonly grouped_types: readonly NotificationType[];
    }) => Promise<number>;
};

/** Why a mark didn't reach the server. */
export type MarkFailure = { readonly error: unknown };

/** What `markRead` changed, to put back if the server refuses it. */
type Backup = { readonly marker: string | undefined; readonly count: number };

/** The marker and unread count of the viewer's notifications. */
export class Unread {
    readonly #context: UnreadContext;
    #loading: Promise<void> | undefined;
    #refreshing: Promise<void> | undefined;
    #again = false;
    /** Counts the marks finished, so a count asked for before one isn't used after it. */
    #epoch = 0;
    /** The marks sent and not answered yet. */
    #sending = 0;
    /** The last mark sent, which waits for the ones before it. It never rejects. */
    #sent: Promise<void> = Promise.resolve();
    /** What the last refused mark threw. */
    #refusal: unknown;
    /** The state before the first of the marks sending. */
    #backup: Backup | undefined;

    /** Whether `load` has finished, with the marker or with an error. */
    loaded = $state(false);
    /** The id of the newest notification read, or `undefined` if none is. */
    marker = $state.raw<string | undefined>(undefined);
    /** How many groups are unread. */
    count = $state(0);
    /** The message of the last failure, until the next load or mark. */
    error = $state.raw<string | undefined>(undefined);

    constructor(context: UnreadContext) {
        this.#context = context;
    }

    /** Gets the marker and the count. */
    load(): Promise<void> {
        const loading = this.#load().finally(() => {
            if (this.#loading === loading) this.#loading = undefined;
        });
        this.#loading = loading;

        return loading;
    }

    async #load(): Promise<void> {
        this.error = undefined;

        for (;;) {
            const epoch = this.#epoch;

            try {
                const [markers, count] = await Promise.all([
                    this.#context.markers.get(["notifications"]),
                    this.#context.unreadCount({ grouped_types: GROUPED_TYPES }),
                ]);

                if (epoch !== this.#epoch || this.#sending > 0) {
                    // The server may have answered before it had the marker.
                    await this.#sent;
                    continue;
                }

                this.marker = markers.notifications?.last_read_id;
                this.count = count;
            } catch (error) {
                this.error = messageOf(error);
            }

            break;
        }

        this.loaded = true;
    }

    /**
     * Gets the count again. Calls while it is getting it share one more request after it, and
     * resolve when that is done.
     */
    refresh(): Promise<void> {
        this.#again = true;
        this.#refreshing ??= this.#refresh().finally(() => {
            this.#refreshing = undefined;
        });

        return this.#refreshing;
    }

    async #refresh(): Promise<void> {
        // The count of a load that ends later would replace a newer one.
        if (this.#loading !== undefined) await this.#loading;

        while (this.#again) {
            this.#again = false;
            const epoch = this.#epoch;

            try {
                const count = await this.#context.unreadCount({ grouped_types: GROUPED_TYPES });

                if (epoch !== this.#epoch || this.#sending > 0) {
                    // The server may have counted before it had the marker.
                    this.#again = true;
                    await this.#sent;
                    continue;
                }

                this.count = count;
            } catch (error) {
                this.error = messageOf(error);
            }
        }
    }

    /**
     * Marks every notification up to `newestId` read, at once here and then on the server. An id
     * that isn't newer than the marker sends nothing. If the server refuses, it puts back what was
     * before and sets `error`. Resolves to the failure if `newestId` didn't end up marked, also
     * when the mark that was to cover it was already being sent.
     */
    async markRead(newestId: string): Promise<MarkFailure | undefined> {
        if (this.marker === undefined || newestId > this.marker) {
            this.#backup ??= { marker: this.marker, count: this.count };
            this.marker = newestId;
            this.count = 0;
            this.error = undefined;
            this.#sending++;

            // Marks go one after another, so the server never ends on an older one.
            this.#sent = this.#sent.then(() => this.#send(newestId));
        }

        // A mark still being sent may cover this one.
        while (this.#sending > 0 && !this.#confirmed(newestId)) await this.#sent;

        return this.#confirmed(newestId) ? undefined : { error: this.#refusal };
    }

    /** Whether the server has the mark of `id`, as far as is known. */
    #confirmed(id: string): boolean {
        const { marker } = this.#backup ?? this;

        return marker !== undefined && id <= marker;
    }

    async #send(id: string): Promise<void> {
        try {
            await this.#context.markers.set({ notifications: { last_read_id: id } });
            this.#backup = this.#sending > 1 ? { marker: id, count: 0 } : undefined;
        } catch (error) {
            this.#refusal = error;

            // With a newer mark behind it, this one is replaced anyway.
            if (this.marker === id && this.#backup !== undefined) {
                this.marker = this.#backup.marker;
                this.count = this.#backup.count;
                this.#backup = undefined;
                this.error = messageOf(error);
            }
        }

        this.#sending--;
        this.#epoch++;
    }
}
