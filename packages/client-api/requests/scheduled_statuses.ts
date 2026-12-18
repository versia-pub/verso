import { z } from "zod";
import type { Body } from "./fields.ts";
import { DateTime } from "./statuses.ts";

/**
 * The body of a request that moves when a scheduled status is posted.
 * @see https://docs.joinmastodon.org/methods/scheduled_statuses/#update
 */
export const ScheduledStatusUpdate = z.object({
    scheduled_at: DateTime.meta({
        description: "Datetime at which the status will be published. Must be at least " +
            "5 minutes into the future.",
    }),
});
export type ScheduledStatusUpdate = Body<typeof ScheduledStatusUpdate>;
