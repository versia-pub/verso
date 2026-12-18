import { z } from "zod";
import type { Body } from "./fields.ts";

/**
 * The body of a request that shares a status. Without a visibility, the booster's default.
 * @see https://docs.joinmastodon.org/methods/statuses/#boost
 */
export const StatusReblog = z.object({
    visibility: z.enum(["public", "unlisted", "private"]).optional(),
});
export type StatusReblog = Body<typeof StatusReblog>;
