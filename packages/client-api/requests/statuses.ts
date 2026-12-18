import { z } from "zod";
import { type Body, Flag, Integer, Strings, Text } from "./fields.ts";
import type { Limits } from "./limits.ts";
import { FocusPoint, MediaDescription } from "./media.ts";

/** A time to post a status at. */
export const DateTime = z.iso.datetime({ offset: true }).transform((at) => new Date(at));

/** When to post a new status, if later: empty or `null` for now. */
export const ScheduledAt = z.union([
    z.literal("").transform(() => undefined),
    z.null().transform(() => undefined),
    DateTime,
]).optional().meta({
    description: "Datetime at which to schedule a status. Providing this parameter will cause " +
        "ScheduledStatus to be returned instead of Status. Must be at least 5 minutes in the " +
        "future.",
});

/**
 * The body of a request that shares a status. Without a visibility, the booster's default.
 * @see https://docs.joinmastodon.org/methods/statuses/#boost
 */
export const StatusReblog = z.object({
    visibility: z.enum(["public", "unlisted", "private"]).optional(),
});
export type StatusReblog = Body<typeof StatusReblog>;

/**
 * The options for deleting a status.
 * @see https://docs.joinmastodon.org/methods/statuses/#delete
 */
export const StatusDelete = z.object({
    delete_media: Flag.optional().meta({
        description: "Whether to delete the status's media at once, rather than keep it for a " +
            "redraft.",
    }),
});

/** What a status says, whether it is new or edited. */
const text = {
    sensitive: Flag.optional(),
    /** Empty or `null` for the author's default, or for an edit, the status's own. */
    language: z.union([z.literal(""), z.string().regex(/^[a-z]{2}$/)]).nullish(),
};

/**
 * A poll in a status, limited by `limits`. Its options are trimmed, and blank ones left out.
 * @see https://docs.joinmastodon.org/methods/statuses/#form-data-parameters
 */
// deno-lint-ignore explicit-module-boundary-types -- the client derives its types from the schema
export const StatusPoll = (limits: Limits) =>
    z.object({
        options: Strings
            .transform((options) => options.map((option) => option.trim()).filter(Boolean))
            .pipe(
                z.array(Text(limits.poll_option))
                    .min(2, { error: "Must have at least 2 options" })
                    .max(limits.poll_options, {
                        error: `Must have at most ${limits.poll_options} options`,
                    })
                    .refine((options) => new Set(options).size === options.length, {
                        error: "Must not have the same option twice",
                    }),
            )
            .meta({
                description:
                    "Possible answers to the poll. If provided, `poll[expires_in]` must be provided.",
            }),
        expires_in: Integer.pipe(
            z.int()
                .min(limits.poll_min_seconds, {
                    error: `Must be at least ${limits.poll_min_seconds} seconds`,
                })
                .max(limits.poll_max_seconds, {
                    error: `Must be at most ${limits.poll_max_seconds} seconds`,
                }),
        ).meta({
            description: "Duration that the poll should be open, in seconds. If provided, " +
                "`poll[options]` must be provided.",
        }),
        multiple: Flag.default(false).meta({
            description: "Allow multiple choices? Defaults to false.",
        }),
        hide_totals: Flag.default(false).meta({
            description: "Hide vote counts until the poll ends? Defaults to false.",
        }),
    }).transform((poll) => ({
        options: poll.options,
        expiresIn: poll.expires_in,
        multiple: poll.multiple,
        hideTotals: poll.hide_totals,
    }));

/** The uploads attached to a status, in order, at most `limits.attachments` of them. */
const MediaIds = (limits: Limits) =>
    z.union([
        // As forms send one id, or a field left empty.
        z.string().transform((id) => id === "" ? [] : [id]),
        z.array(z.string()),
        z.null().transform(() => []),
    ])
        .pipe(
            z.array(z.string()).max(limits.attachments, {
                error: `At most ${limits.attachments} files can be attached`,
            }),
        );

/** A change to the description of media attached to a status. */
const MediaAttribute = (limits: Limits) =>
    z.object({
        id: z.string(),
        description: MediaDescription(limits).optional(),
        focus: FocusPoint.optional(),
    });

/** Who may quote a status, which Verso doesn't act on. */
const quotePolicy = z.enum(["public", "followers", "nobody"]).optional();

/** Text may be blank if media is attached, or a status is quoted. */
const blankUnlessAttached = {
    check: (body: { status: string; media_ids?: string[]; quoted_status_id?: string | null }) =>
        body.status.trim() !== "" || (body.media_ids ?? []).length > 0 ||
        Boolean(body.quoted_status_id),
    error: { error: "Can't be blank without attachments", path: ["status"] },
};

/**
 * The body of a request that posts or schedules a status. It is plain text, unless
 * `content_type` says Markdown, as on Pleroma. A quote policy is accepted and ignored; Verso
 * doesn't restrict quotes.
 * @see https://docs.joinmastodon.org/methods/statuses/#create
 */
// deno-lint-ignore explicit-module-boundary-types -- the client derives its types from the schema
export const StatusCreate = (limits: Limits) =>
    z.object({
        ...text,
        status: z.string().default(""),
        media_ids: MediaIds(limits).default([]),
        content_type: z.enum(["text/plain", "text/markdown"]).default("text/plain"),
        spoiler_text: z.string().default(""),
        poll: StatusPoll(limits).nullish(),
        visibility: z.enum(["public", "unlisted", "private", "direct"]).optional(),
        in_reply_to_id: z.string().nullish(),
        quoted_status_id: z.string().nullish(),
        quote_approval_policy: quotePolicy,
        scheduled_at: ScheduledAt,
    })
        .refine(blankUnlessAttached.check, blankUnlessAttached.error);
export type StatusCreate = Body<ReturnType<typeof StatusCreate>>;

/**
 * The body of a request that edits a status. Omitted fields stay as they were, including the
 * text format. A content warning left unchanged isn't counted toward the length limit.
 * @see https://docs.joinmastodon.org/methods/statuses/#edit
 */
// deno-lint-ignore explicit-module-boundary-types -- the client derives its types from the schema
export const StatusUpdate = (limits: Limits) =>
    z.object({
        ...text,
        status: z.string(),
        /** Replaces the status's media. If omitted, the media stays as it was. */
        media_ids: MediaIds(limits).optional(),
        media_attributes: z.array(MediaAttribute(limits)).default([]),
        content_type: z.enum(["text/plain", "text/markdown"]).optional(),
        spoiler_text: z.string().optional(),
        /** Replaces the status's poll, or with `null`, removes it. If omitted, it stays. */
        poll: StatusPoll(limits).nullable().optional(),
        /** Ignored, as is `quoted_status_id`, which can't be changed. */
        quote_approval_policy: quotePolicy,
    });
export type StatusUpdate = Body<ReturnType<typeof StatusUpdate>>;
