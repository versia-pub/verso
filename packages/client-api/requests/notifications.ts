import { z } from "zod";
import type { Body } from "./fields.ts";

/** The 100-character cap on the id is longer than any id Verso makes. */
const Position = z.object({
    last_read_id: z.string().min(1).max(100).meta({
        description: "ID of the last status or notification read.",
    }),
}).optional();

/**
 * The body of a request that saves where the user read up to in timelines. Timelines left out keep
 * their position.
 * @see https://docs.joinmastodon.org/methods/markers/#create
 */
export const MarkersSave = z.object({ home: Position, notifications: Position });
export type MarkersSave = Body<typeof MarkersSave>;
