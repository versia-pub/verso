/**
 * Voting in the poll of a status.
 * @module
 */
import { ApiError, type Client, type Poll } from "../api/mod.ts";
import type { Store } from "./store.ts";

/** The client calls voting makes. */
export type PollApi = Pick<Client["polls"], "vote" | "get">;

/** How a vote ended: counted, or refused because the poll ended or the viewer had voted. */
export type VoteOutcome = "voted" | "ended" | "already";

/** Votes in the polls of statuses in `store` through `api`. */
export class PollActions {
    readonly #store: Store;
    readonly #api: PollApi;

    constructor(store: Store, api: PollApi) {
        this.#store = store;
        this.#api = api;
    }

    /**
     * Votes for `choices` in the poll of the status `statusId`, which is the one shown and not a
     * boost of it. Nothing shows before the server answers, as a vote is final. Rejects with the
     * server's error, unless it refused because the poll ended or the viewer had voted. Undefined,
     * asking nothing, for a status that is gone.
     */
    async vote(statusId: string, choices: readonly number[]): Promise<VoteOutcome | undefined> {
        const status = this.#store.status(statusId);
        if (status === undefined) return undefined;

        const pollId = status.poll?.id;
        if (pollId === undefined) {
            throw new Error(`The status ${statusId} has no poll in the store`);
        }

        try {
            this.#keep(statusId, await this.#api.vote(pollId, choices));
        } catch (thrown) {
            if (!(thrown instanceof ApiError) || thrown.status !== 422) throw thrown;

            // A failed fetch leaves the refusal as the error to report.
            const poll = await this.#api.get(pollId).catch(() => {
                throw thrown;
            });
            this.#keep(statusId, poll);
            if (poll.expired) return "ended";
            if (poll.voted) return "already";

            throw thrown;
        }

        return "voted";
    }

    /** Stores `poll` on the latest copy of the status, if that still has this poll. */
    #keep(statusId: string, poll: Poll): void {
        const latest = this.#store.status(statusId);
        if (latest?.poll?.id === poll.id) this.#store.addStatus({ ...latest, poll });
    }
}
