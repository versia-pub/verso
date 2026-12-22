/**
 * The refresh the open page offers, which a pull or a click on its nav link runs.
 * @module
 */
import { useApp } from "../ui/app-context.ts";
import type { ToastsState } from "../ui/toasts.svelte.ts";

/** Gets a page's newest, and resolves to the message of what went wrong, if any. */
export type Refresh = () => Promise<string | undefined>;

/** The shortest a refresh lasts, so its spinner doesn't flash. */
const MIN_MS = 400;
/** The longest, so a request that hangs doesn't hold the page down. */
const MAX_MS = 30_000;

type Options = {
    /** Reconnects the live connection without waiting out its backoff. */
    wake: () => void;
    announce: (text: string) => void;
    toasts: Pick<ToastsState, "show">;
    wait?: (ms: number) => Promise<void>;
};

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs the refresh of the page that is open. */
export class PageRefresh {
    /** Raw, so a page's cleanup can tell by identity whether it is still the page's own. */
    current = $state.raw<Refresh>();
    #going = $state.raw<Refresh>();
    readonly #options: Options;

    constructor(options: Options) {
        this.#options = options;
    }

    /** Whether the open page is refreshing. */
    get running(): boolean {
        return this.#going !== undefined && this.#going === this.current;
    }

    /** Refreshes the open page, if it offers that and isn't refreshing already. */
    async run(): Promise<void> {
        const refresh = this.current;
        if (refresh === undefined || this.running) return;

        const { wake, announce, toasts, wait = sleep } = this.#options;
        this.#going = refresh;
        wake();
        announce("Refreshing…");
        const late = wait(MAX_MS).then(() => "Timed out");
        const [problem] = await Promise.all([Promise.race([refresh(), late]), wait(MIN_MS)]);

        // The viewer has left the page, so its outcome is no news to them.
        if (this.current !== refresh) return;

        this.#going = undefined;
        if (problem === undefined) {
            announce("Refreshed.");
        } else {
            announce("");
            toasts.show("Couldn't refresh. Try again.", "error");
        }
    }
}

/** Offers `get()` as the page's refresh while the calling component is mounted. */
export const usePageRefresh = (get: () => Refresh | undefined): void => {
    const page = useApp().refresh;

    $effect(() => {
        const mine = get();
        if (mine === undefined) return;

        page.current = mine;

        return () => {
            if (page.current === mine) page.current = undefined;
        };
    });
};
