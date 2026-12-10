/**
 * Which notifications the viewer hasn't read: the notifications marker, which the server keeps so
 * that every client agrees, and the count of unread groups.
 * @module
 */
import type { NotificationGroup, NotificationType } from "../../api/mod.ts";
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
    readonly onChange: () => void;
};

/** Whether `group` has a notification after `marker`, or any, when there is no marker. */
export const isUnread = (group: NotificationGroup, marker: string | undefined): boolean =>
    marker === undefined || group.most_recent_notification_id > marker;

/** What `markRead` changed, to put back if the server refuses it. */
type Backup = { readonly marker: string | undefined; readonly count: number };

/** The marker and unread count of the viewer's notifications. Every change calls `onChange`. */
export class Unread {
    readonly #context: UnreadContext;
    #marker: string | undefined;
    #count = 0;
    #error: string | undefined;
    #loaded = false;
    #loading: Promise<void> | undefined;
    #refreshing: Promise<void> | undefined;
    #again = false;
    /** Counts the marks finished, so a count asked for before one isn't used after it. */
    #epoch = 0;
    /** The marks sent and not answered yet. */
    #sending = 0;
    /** The last mark sent, which waits for the ones before it. It never rejects. */
    #sent: Promise<void> = Promise.resolve();
    /** The state before the first of the marks sending. */
    #backup: Backup | undefined;

    constructor(context: UnreadContext) {
        this.#context = context;
    }

    /** Whether `load` has finished, with the marker or with an error. */
    get loaded(): boolean {
        return this.#loaded;
    }

    /** The id of the newest notification read, or `undefined` if none is. */
    get marker(): string | undefined {
        return this.#marker;
    }

    /** How many groups are unread. */
    get count(): number {
        return this.#count;
    }

    /** The message of the last failure, until the next load or mark. */
    get error(): string | undefined {
        return this.#error;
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
        this.#error = undefined;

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

                this.#marker = markers.notifications?.last_read_id;
                this.#count = count;
            } catch (error) {
                this.#error = messageOf(error);
            }

            break;
        }

        this.#loaded = true;
        this.#context.onChange();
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

                this.#count = count;
            } catch (error) {
                this.#error = messageOf(error);
            }

            this.#context.onChange();
        }
    }

    /**
     * Marks every notification up to `newestId` read, at once here and then on the server. An id
     * that isn't newer than the marker does nothing. If the server refuses, it puts back what was
     * before and sets `error`.
     */
    async markRead(newestId: string): Promise<void> {
        if (this.#marker !== undefined && newestId <= this.#marker) return;

        this.#backup ??= { marker: this.#marker, count: this.#count };
        this.#marker = newestId;
        this.#count = 0;
        this.#error = undefined;
        this.#sending++;
        this.#context.onChange();

        // Marks go one after another, so the server never ends on an older one.
        const sent = this.#sent.then(() => this.#send(newestId));
        this.#sent = sent;

        await sent;
    }

    async #send(id: string): Promise<void> {
        try {
            await this.#context.markers.set({ notifications: { last_read_id: id } });
            this.#backup = this.#sending > 1 ? { marker: id, count: 0 } : undefined;
        } catch (error) {
            // With a newer mark behind it, this one is replaced anyway.
            if (this.#marker === id && this.#backup !== undefined) {
                this.#marker = this.#backup.marker;
                this.#count = this.#backup.count;
                this.#backup = undefined;
                this.#error = messageOf(error);
            }
        }

        this.#sending--;
        this.#epoch++;
        this.#context.onChange();
    }
}
