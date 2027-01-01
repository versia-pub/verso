/**
 * Telling whether the browser draws scrollbars over the content or beside it.
 * @module
 */

/** Marks the root when a scrollbar takes no space, which lets a panel show one. */
export const markOverlayScrollbars = (): void => {
    const probe = document.createElement("div");
    probe.style.cssText =
        "position:absolute;visibility:hidden;overflow:scroll;width:100px;height:100px";
    document.body.append(probe);
    const overlay = probe.offsetWidth === probe.clientWidth;
    probe.remove();

    document.documentElement.classList.toggle("overlay-scrollbars", overlay);
};
