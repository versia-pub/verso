/**
 * A load that reports its status, shares one call while it runs, and can be run again.
 * @module
 */

/** Where a load is. */
export type LoadStatus = "idle" | "loading" | "failed" | "ready";

/** One load and its status. */
export class LoadTask {
    readonly #call: () => Promise<void>;
    #inflight: Promise<void> | undefined;

    status = $state<LoadStatus>("idle");
    /** The last failure, cleared when a load succeeds. */
    error = $state.raw<unknown>(undefined);

    constructor(call: () => Promise<void>) {
        this.#call = call;
    }

    /**
     * Runs the call, or joins the one in flight. Data already loaded stays shown while it
     * refreshes. It never rejects: a failure shows in `status` and `error`.
     */
    run(): Promise<void> {
        if (this.#inflight !== undefined) return this.#inflight;

        const done = this.#start().finally(() => {
            this.#inflight = undefined;
        });
        this.#inflight = done;

        return done;
    }

    async #start(): Promise<void> {
        if (this.status !== "ready") this.status = "loading";
        try {
            await this.#call();
            this.error = undefined;
            this.status = "ready";
        } catch (error) {
            this.error = error;
            this.status = "failed";
        }
    }
}
