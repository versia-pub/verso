/**
 * Telling every process which statuses appeared, changed or went, so its streaming sessions can
 * send them to the viewers who may see them. A message only names a status, or for a deleted one,
 * who could see it, so nothing private travels between processes.
 * @see https://docs.joinmastodon.org/methods/streaming/#events
 * @module
 */
import { z } from "zod";
import type { Visibility } from "../kernel/visibility.ts";
import type { Context, EventHandler, Subscriber } from "../kernel/context.ts";
import { type Channel, publish } from "../kernel/pubsub.ts";

const visibility: z.ZodType<Visibility> = z.enum(["public", "unlisted", "private", "direct"]);

const StatusMessage = z.discriminatedUnion("event", [
    // A status or boost appeared, or a status was edited. Mastodon calls an edit `status.update`.
    z.object({ event: z.enum(["update", "status.update"]), noteId: z.string() }),
    // A status or boost was deleted. Only those who could see it are told.
    z.object({
        event: z.literal("delete"),
        noteId: z.string(),
        accountId: z.string(),
        visibility,
        mentionIds: z.array(z.string()),
    }),
]);

export type StatusMessage = z.infer<typeof StatusMessage>;

/** The channel that says a status appeared, changed or went, with Mastodon's event names. */
export const statusMessages: Channel<StatusMessage> = {
    name: "streaming.statuses",
    schema: StatusMessage,
};

const streamUpdate = (ctx: Context, noteId: string) =>
    publish(ctx, statusMessages, { event: "update", noteId });

const streamEdit = (ctx: Context, noteId: string) =>
    publish(ctx, statusMessages, { event: "status.update", noteId });

const deleted: EventHandler<"notes.deleted"> = (ctx, event) => {
    const { noteId, accountId, visibility, mentionIds } = event;

    return publish(ctx, statusMessages, {
        event: "delete",
        noteId,
        accountId,
        visibility,
        mentionIds: [...mentionIds],
    });
};

/** Sends what each event means for streams once the transaction commits, if anything. */
export const streamStatuses: Subscriber = {
    "notes.posted": (ctx, event) => streamUpdate(ctx, event.noteId),
    "notes.edited": (ctx, event) => streamEdit(ctx, event.noteId),
    "notes.received": (ctx, event) => (event.edited ? streamEdit : streamUpdate)(ctx, event.noteId),
    "notes.deleted": deleted,
    // A boost is a status of its own.
    "interactions.shared": (ctx, event) => streamUpdate(ctx, event.shareId),
    "interactions.unshared": (ctx, event) =>
        publish(ctx, statusMessages, {
            event: "delete",
            noteId: event.shareId,
            accountId: event.accountId,
            visibility: event.visibility,
            mentionIds: [],
        }),
    "interactions.received": async (ctx, event) => {
        if (event.kind === "share") await streamUpdate(ctx, event.id);
    },
};
