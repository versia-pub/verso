/**
 * The instance as the UI reads it: as saved by an earlier launch, then as the server says.
 * @module
 */
import type { Instance } from "../api/mod.ts";
import { isUnreached, messageOf } from "../errors.ts";

/** The instance the app is served from. A failed load keeps what it held. */
export class InstanceState {
    current = $state.raw<Instance>();
    /** Whether `current` came from the server since the page opened. */
    confirmed = $state(false);
    /** What the last failed load said, until one works. */
    error = $state<string>();
    /** Whether that load got no answer from the server. */
    unreached = $state(false);
    /** Whether a load is running. */
    loading = $state(false);

    readonly #get: () => Promise<Instance>;
    #loading: Promise<void> | undefined;

    constructor(get: () => Promise<Instance>) {
        this.#get = get;
    }

    /** Shows the saved `instance` until a load works. */
    seed(instance: Instance): void {
        if (!this.confirmed) this.current = instance;
    }

    /** Asks the server for the instance. A call while one is running joins it. */
    load(): Promise<void> {
        this.loading = true;

        return this.#loading ??= this.#load().finally(() => {
            this.#loading = undefined;
            this.loading = false;
        });
    }

    async #load(): Promise<void> {
        try {
            this.current = await this.#get();
            this.confirmed = true;
            this.error = undefined;
            this.unreached = false;
        } catch (thrown) {
            this.error = `Couldn't load the instance: ${messageOf(thrown)}`;
            this.unreached = isUnreached(thrown);
        }
    }
}
