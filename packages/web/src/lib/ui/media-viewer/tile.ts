/**
 * Finds the tile of an attachment in the page, which the media viewer zooms to and from.
 * @module
 */
import { onScreen } from "../../app/view-transition-dom.ts";

/**
 * The picture and open button of the tile of attachment `id` that is on screen, if any. A tile in
 * an open dialog wins, since the post behind it can have the same attachment, and one in `from`
 * wins over the rest, since versions of a post can share attachments.
 */
export const tileOf = (
    id: string,
    from?: Element | null,
): { picture: HTMLElement; button: HTMLElement | null } | undefined => {
    const media = `[data-media="${CSS.escape(id)}"]`;
    const inDialog = document.querySelectorAll(`dialog[open] li${media}`);
    const tiles = inDialog.length > 0 ? inDialog : document.querySelectorAll(`main ${media}`);
    const nearest = [...tiles].filter((tile) => from?.contains(tile));

    for (const tile of [...nearest, ...tiles]) {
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
