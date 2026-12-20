/**
 * Finds the tile of an attachment in the page, which the media viewer zooms to and from.
 * @module
 */
import { onScreen } from "../../app/view-transition-dom.ts";

/** The picture and open button of the tile of attachment `id` that is on screen, if any. */
export const tileOf = (
    id: string,
): { picture: HTMLElement; button: HTMLElement | null } | undefined => {
    for (const tile of document.querySelectorAll(`main [data-media="${CSS.escape(id)}"]`)) {
        const picture = tile.querySelector<HTMLElement>(".status-media__picture");

        if (picture !== null && onScreen(picture)) {
            const button = tile.querySelector<HTMLElement>(
                "button.status-media__open, button.status-media__more",
            );

            return { picture, button };
        }
    }

    return undefined;
};
