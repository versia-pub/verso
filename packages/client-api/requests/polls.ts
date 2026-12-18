import { z } from "zod";
import { Integer } from "./fields.ts";

/**
 * The body of a request that votes in a poll.
 * @see https://docs.joinmastodon.org/methods/polls/#vote
 */
export const PollVote = z.object({
    choices: z.union([Integer.transform((choice) => [choice]), z.array(Integer)])
        .pipe(z.array(z.int()).min(1))
        .meta({
            description: "Provide your own votes as an index for each option (starting from 0).",
        }),
});
