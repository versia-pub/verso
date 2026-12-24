/**
 * Finds the tile of an attachment in the page, which the media viewer zooms to and from.
 * @module
 */
import { onScreen } from "../../app/view-transition-dom.ts";

/**
 * The picture and open button of the tile of attachment `id` that is on screen, if any. The
 * composer's tile wins, since a post being edited has the same attachment behind the dialog.
 */
export const tileOf = (
    id: string,
): { picture: HTMLElement; button: HTMLElement | null } | undefined => {
    const media = `[data-media="${CSS.escape(id)}"]`;
    const composing = document.querySelectorAll(`dialog[open] li${media}`);
    const tiles = composing.length > 0 ? composing : document.querySelectorAll(`main ${media}`);

    for (const tile of tiles) {
        const picture = tile.querySelector<HTMLElement>(
            ".status-media__picture, .media-tile__image",
        );

        if (picture !== null && onScreen(picture)) {
            const button = tile.querySelector<HTMLElement>(
                "button.status-media__open, button.status-media__more, button.media-tile__button",
            );

            return { picture, button };
        }
    }

    return undefined;
};
