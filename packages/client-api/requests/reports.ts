import { z } from "zod";
import { ReportCategory } from "../report.ts";
import { type Body, Flag, Strings, Text } from "./fields.ts";

/** Mastodon's limit on the length of a report's comment, in characters. */
export const reportCommentLimit = 1000;

/**
 * The body of a request that files a report.
 * @see https://docs.joinmastodon.org/methods/reports/#post
 */
export const ReportCreate = z.object({
    account_id: z.string(),
    status_ids: Strings.default([]),
    comment: Text(reportCommentLimit).default(""),
    forward: Flag.default(false),
    forward_to_domains: Strings.optional(),
    category: ReportCategory.optional(),
    rule_ids: Strings.default([]),
});
export type ReportCreate = Body<typeof ReportCreate>;
