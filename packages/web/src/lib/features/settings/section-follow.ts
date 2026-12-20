/**
 * When the settings page scrolls to a card and when it moves the address: the address follows
 * only scrolls the viewer makes.
 * @module
 */

/** Decides what the settings page does as its address changes and its cards scroll past. */
export class SectionFollow {
    #address: string | undefined;
    /** The card the address was last moved to by scrolling, until the page sees that change. */
    #moved: string | undefined;
    /** Whether the viewer has scrolled, or tried to, since the page last scrolled itself. */
    #viewerScrolling = false;

    /**
     * The address now names the card `id`, or none. Gives the card to scroll to: every change to a
     * card scrolls to it, except one `reported` made.
     */
    navigated(id: string | undefined): string | undefined {
        const own = this.#moved;

        this.#moved = undefined;
        this.#address = id;
        // The page scrolls itself to the card, and the cards that pass then aren't the viewer's.
        this.#viewerScrolling = false;

        return id === undefined || id === own ? undefined : id;
    }

    /** The viewer scrolled, or pressed or touched something that may scroll the page. */
    scrolled(): void {
        this.#viewerScrolling = true;
    }

    /** The card `id` came to the top of the window. Gives the address to move to, if any. */
    reported(id: string): string | undefined {
        if (!this.#viewerScrolling || id === this.#address) return undefined;

        this.#moved = id;
        this.#address = id;

        return id;
    }
}
