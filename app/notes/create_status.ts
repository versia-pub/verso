import type { ScheduledStatus, Status } from "@versia/client-api";
import type { z } from "zod";
import { NotFound, ServiceUnavailable } from "../kernel/errors.ts";
import type { Context } from "../kernel/context.ts";
import { renderScheduled } from "../schedules/render.ts";
import { findScheduled } from "../schedules/schedule_queries.ts";
import { scheduleNote } from "../schedules/schedules.ts";
import type { draft } from "./drafts.ts";
import { paramsOf } from "./drafts.ts";
import { claim, type Earlier, record, release, type Target } from "./idempotency.ts";
import { insertDraft, prepareDraft } from "./notes.ts";
import { renderStatuses } from "./render.ts";
import { visibleNote } from "./visibility.ts";

/** What posting a status takes, as the route validates it. */
export type NewStatus = z.output<ReturnType<typeof draft>>;

/** What a repeat of a request gives, which is what the first request gave. */
const repeat = async (
    ctx: Context,
    accountId: string,
    earlier: Earlier,
): Promise<Status | ScheduledStatus> => {
    if (earlier.kind === "running") throw new ServiceUnavailable();

    if (earlier.kind === "note") {
        const note = await visibleNote(ctx, earlier.id, accountId);
        if (note === undefined) throw new NotFound();

        return (await renderStatuses(ctx, [note], accountId))[0];
    }

    const row = await findScheduled(ctx, accountId, earlier.id);
    if (row === undefined) throw new NotFound();

    return (await renderScheduled(ctx, [row]))[0];
};

/** Posts or schedules `body`, and calls `remember` in the transaction that does. */
const post = async (
    ctx: Context,
    accountId: string,
    body: NewStatus,
    remember?: (tx: Context, target: Target) => Promise<void>,
): Promise<Status | ScheduledStatus> => {
    // A time already past means now.
    const scheduledAt = body.scheduled_at;
    if (scheduledAt !== undefined && scheduledAt > ctx.clock.now()) {
        const row = await ctx.transaction(async (tx) => {
            const scheduled = await scheduleNote(tx, accountId, scheduledAt, paramsOf(body));
            if (scheduled !== undefined) await remember?.(tx, { scheduled_note_id: scheduled.id });

            return scheduled;
        });
        if (row === undefined) throw new NotFound("The status replied to doesn't exist");

        return (await renderScheduled(ctx, [row]))[0];
    }

    const prepared = await prepareDraft(ctx, {
        text: body.status,
        format: body.content_type,
        spoilerText: body.spoiler_text,
        visibility: body.visibility,
        sensitive: body.sensitive,
        language: body.language || undefined,
        inReplyToId: body.in_reply_to_id ?? undefined,
        quotedStatusId: body.quoted_status_id || undefined,
        mediaIds: body.media_ids,
        poll: body.poll ?? undefined,
    });
    const note = await ctx.transaction(async (tx) => {
        const posted = await insertDraft(tx, accountId, prepared);
        if (posted !== undefined) await remember?.(tx, { note_id: posted.id });

        return posted;
    });
    // Mastodon gives the same answer when the status replied to exists but can't be seen.
    if (note === undefined) throw new NotFound("The status replied to doesn't exist");

    return (await renderStatuses(ctx, [note], accountId))[0];
};

/**
 * Posts `body` as `accountId`, or schedules it if `scheduled_at` is in the future, and renders it.
 * With an `Idempotency-Key` `header`, a repeat within an hour gives the first request's status,
 * and one while the first is running is a 503.
 */
export const createStatus = async (
    ctx: Context,
    accountId: string,
    body: NewStatus,
    header: string | undefined,
): Promise<Status | ScheduledStatus> => {
    if (!header) return await post(ctx, accountId, body);

    const claimed = await claim(ctx, accountId, header);
    if (claimed.earlier !== undefined) return await repeat(ctx, accountId, claimed.earlier);

    try {
        return await post(
            ctx,
            accountId,
            body,
            (tx, target) => record(tx, accountId, claimed, target),
        );
    } catch (error) {
        await release(ctx, accountId, claimed);
        throw error;
    }
};
