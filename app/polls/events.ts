/**
 * Events about polls for the rest of Verso.
 * @module
 */

/** The poll `pollId` on the status `noteId` ended. */
export type PollEnded = {
    readonly type: "polls.ended";
    readonly pollId: string;
    readonly noteId: string;
};

/** The votes of `accountId` in the poll `pollId` on the status `noteId` changed. */
export type PollVoted = {
    readonly type: "polls.voted";
    readonly pollId: string;
    readonly noteId: string;
    readonly accountId: string;
};

/** Votes were counted in the poll `pollId` on the local status `noteId` since it was last sent. */
export type PollUpdated = {
    readonly type: "polls.updated";
    readonly pollId: string;
    readonly noteId: string;
};
