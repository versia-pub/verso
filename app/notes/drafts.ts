/**
 * What the routes that post, schedule and edit statuses need besides their bodies: the length
 * check, and the parameters a scheduled status keeps.
 * @module
 */
import type { StatusCreate } from "@versia/client-api";
import type { z } from "zod";
import type { Limits } from "../config/config_sections.ts";
import { countText } from "../kernel/markup.ts";
import type { ScheduledParams } from "../schedules/tables.ts";

/** Limits the status text and content warning together to at most `limits.status` characters. */
export const limited = (limits: Limits): {
    readonly check: (body: { status: string; spoiler_text?: string }) => boolean;
    readonly error: { readonly error: string; readonly path: string[] };
} => ({
    check: (body: { status: string; spoiler_text?: string }) =>
        countText(body.status) + countText(body.spoiler_text ?? "") <= limits.status,
    error: { error: `Must be at most ${limits.status} characters`, path: ["status"] },
});

/** What a scheduled status will be posted with, as `body` asks. */
export const paramsOf = (body: z.output<ReturnType<typeof StatusCreate>>): ScheduledParams => ({
    text: body.status,
    content_type: body.content_type,
    spoiler_text: body.spoiler_text,
    sensitive: body.sensitive ?? null,
    visibility: body.visibility ?? null,
    language: body.language || null,
    in_reply_to_id: body.in_reply_to_id ?? null,
    quoted_status_id: body.quoted_status_id || null,
    media_ids: body.media_ids.length > 0 ? body.media_ids : null,
    poll: body.poll
        ? {
            options: body.poll.options,
            expires_in: body.poll.expiresIn,
            multiple: body.poll.multiple,
            hide_totals: body.poll.hideTotals,
        }
        : null,
});
