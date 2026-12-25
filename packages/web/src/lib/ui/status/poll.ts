/**
 * What a poll shows and whether it takes votes.
 * @module
 */
import type { Poll } from "../../api/mod.ts";
import { counted } from "./labels.ts";
import { remaining } from "./time.ts";

/** One option of a poll with its share of the votes. */
export type PollShare = {
    readonly title: string;
    /** The votes it got, or `undefined` if the server hides them. */
    readonly votes: number | undefined;
    /** Its share of the votes, from 0 to 100. */
    readonly percent: number;
    /** Whether the viewer voted for it. */
    readonly own: boolean;
};

/** The options of `poll` with their shares, which are of the voters if it allows several votes. */
export const pollShares = (poll: Poll): PollShare[] => {
    const total = poll.multiple ? poll.voters_count ?? poll.votes_count : poll.votes_count;

    return poll.options.map((option, index) => ({
        title: option.title,
        votes: option.votes_count ?? undefined,
        percent: total === 0
            ? 0
            : Math.min(100, Math.round((option.votes_count ?? 0) / total * 100)),
        own: poll.own_votes?.includes(index) ?? false,
    }));
};

/** The first `limit` options, or all with no limit, and how many more there are. */
export const limitOptions = <Option>(
    options: readonly Option[],
    limit?: number,
): { shown: readonly Option[]; more: number } => {
    const shown = options.slice(0, limit);

    return { shown, more: options.length - shown.length };
};

/** How many votes a poll has, like `4 votes`. */
export const pollVotes = (poll: Poll): string => counted(poll.votes_count, "vote");

/** Whether a poll takes no more votes, even if the server hasn't said so yet. */
export const pollEnded = (poll: Poll, now: Date): boolean =>
    poll.expired || (poll.expires_at !== null && Date.parse(poll.expires_at) <= now.getTime());

/** Whether the viewer can still vote in a poll. */
export const canVote = (poll: Poll, now: Date): boolean =>
    !pollEnded(poll, now) && poll.voted !== true;

/** Whether the server hides how the votes are spread. */
export const resultsHidden = (poll: Poll): boolean =>
    poll.options.some((option) => option.votes_count === null);

/** When a poll closes, like `3h left` or `Closed`, or `undefined` if it never does. */
export const pollClosing = (poll: Poll, now: Date): string | undefined => {
    if (pollEnded(poll, now)) return "Closed";

    return poll.expires_at === null ? undefined : `${remaining(poll.expires_at, now)} left`;
};
