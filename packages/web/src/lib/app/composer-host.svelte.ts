/**
 * The full composer's open dialog, which the layout shows over the page.
 * @module
 */
import type { Session } from "../session/state.svelte.ts";
import type { ComposerOpener } from "../ui/app-context.ts";
import type { ComposerTarget } from "../features/compose/target.ts";

/** An open composer. */
export type Composing = {
    /** Tells one opening from the next. */
    readonly id: number;
    readonly target: ComposerTarget;
    /** The element to give focus back to when it closes. */
    readonly opener: Element | null;
};

/** Which composer is open, if any. */
export class ComposerHost implements ComposerOpener {
    #composing = $state.raw<Composing>();
    #closes = $state(0);
    #opened = 0;

    /** Signing out of every account closes the composer. */
    constructor(session: Pick<Session, "signedIn">) {
        // A dialog unmounted by signing out must not open again for the next account.
        $effect(() => {
            if (!session.signedIn) this.#composing = undefined;
        });
    }

    get composing(): Composing | undefined {
        return this.#composing;
    }

    get isOpen(): boolean {
        return this.#composing !== undefined;
    }

    get closes(): number {
        return this.#closes;
    }

    // Each opening is its own dialog, and one that replaces another saves its draft as it goes.
    open = (target: ComposerTarget = {}): void => {
        // The body can't take focus back, so the dialog then gives it to the page's content.
        const focused = document.activeElement === document.body ? null : document.activeElement;
        this.#composing = {
            id: ++this.#opened,
            target,
            opener: this.#composing?.opener ?? focused,
        };
    };

    // A dialog that was closed is done with. One that was removed is replaced or has no page left.
    ended = (reason: "closed" | "removed"): void => {
        if (reason === "closed") this.#composing = undefined;
        this.#closes++;
    };
}
