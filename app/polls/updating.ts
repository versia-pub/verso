/**
 * Live counts in polls on local statuses. A vote in one queues a job that sends the status again,
 * with the votes so far. Votes that arrive while it waits are sent in the same job, so a popular
 * poll is sent about once a minute, not with every vote.
 * @see https://docs.joinmastodon.org/spec/activitypub/#Question
 * @module
 */
import { z } from "zod";
import { defineQueue } from "../jobs/define_queue.ts";
import type { Context, DomainEvent } from "../kernel/context.ts";
import { emit } from "../kernel/events.ts";
import { findNote } from "../notes/note_queries.ts";
import { isPollVoted, type PollUpdated } from "./events.ts";
import { findPoll, type PollWithOptions } from "./poll_queries.ts";
import { hasEnded } from "./polls.ts";

const UpdateJob = z.object({ pollId: z.string() });

/** The queue whose jobs send local polls again with their votes. */
export const pollUpdatesQueue = defineQueue({
    name: "polls-updated",
    payload: UpdateJob,
    concurrency: 2,
    handler: (ctx, payload) => updatePoll(ctx, payload),
});

/** How long after a vote the poll is sent. The spec asks for about one a minute. */
export const updateDelayMs = 60_000;

/**
 * The poll `pollId`, if its status is a local one and its votes are to be sent now. That means it
 * hasn't ended, because its results are sent when it does, and it doesn't hide its totals.
 */
const livePoll = async (ctx: Context, pollId: string): Promise<PollWithOptions | undefined> => {
    const poll = await findPoll(ctx, pollId);
    if (poll === undefined || poll.hide_totals || hasEnded(ctx, poll)) return undefined;

    const note = await findNote(ctx, poll.note_id);
    return note?.instance_id === null ? poll : undefined;
};

/** Queues the sending of a local poll that someone voted in, unless one is queued already. */
export const queuePollUpdate = async (ctx: Context, event: DomainEvent): Promise<void> => {
    if (!isPollVoted(event) || await livePoll(ctx, event.pollId) === undefined) return;

    await pollUpdatesQueue.enqueue(ctx, { pollId: event.pollId }, {
        runAt: new Date(ctx.clock.now().getTime() + updateDelayMs),
        maxAttempts: 3,
        dedupeKey: `poll-update:${event.pollId}`,
    });
};

/**
 * Emits that the poll in the job is to be sent again. A poll that was deleted, ended or changed to
 * hide its totals since the vote isn't.
 */
const updatePoll = async (ctx: Context, payload: z.infer<typeof UpdateJob>): Promise<void> => {
    await ctx.transaction(async (tx) => {
        const poll = await livePoll(tx, payload.pollId);
        if (poll === undefined) return;

        const event: PollUpdated = {
            type: "polls.updated",
            pollId: poll.id,
            noteId: poll.note_id,
        };
        await emit(tx, event);
    });
};
