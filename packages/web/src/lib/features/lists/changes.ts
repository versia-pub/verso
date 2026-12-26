/**
 * Changes on their way to the server, and loads that wait them out.
 * @module
 */

/** Keeps a load from bringing back what a change has replaced. */
export class Changes {
    readonly #running = new Set<Promise<unknown>>();
    #started = 0;

    /** Runs `change`, which loads wait for. */
    run<T>(change: () => Promise<T>): Promise<T> {
        this.#started++;
        const done: Promise<T> = change().finally(() => this.#running.delete(done));
        this.#running.add(done);

        return done;
    }

    /** Gives `take` an answer of `ask` that no change overlapped, asking again until there is one. */
    async load<T>(ask: () => Promise<T>, take: (answer: T) => void): Promise<void> {
        for (;;) {
            while (this.#running.size > 0) await Promise.allSettled(this.#running);

            const started = this.#started;
            const answer = await ask();
            if (started === this.#started) return take(answer);
        }
    }
}
