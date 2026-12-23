/**
 * The report dialog that is open, which the layout shows over the page.
 * @module
 */
import type { ReportTarget } from "../features/report/report.ts";
import type { Session } from "../session/state.svelte.ts";

/** An open report dialog. */
export type Reporting = {
    /** Tells one opening from the next. */
    readonly id: number;
    readonly target: ReportTarget;
};

/** Which report is open, if any. */
export class ReportHost {
    #current = $state.raw<Reporting>();
    #opened = 0;

    constructor(session: Pick<Session, "currentId">) {
        // A report is one account's, so it closes when that account signs out or another takes over.
        $effect(() => {
            void session.currentId;
            this.#current = undefined;
        });
    }

    get current(): Reporting | undefined {
        return this.#current;
    }

    open = (target: ReportTarget): void => {
        this.#current = { id: ++this.#opened, target };
    };

    close = (): void => {
        this.#current = undefined;
    };
}
