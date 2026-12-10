import type { Attachment } from "svelte/attachments";

/** How far before the end of a list the next page starts to load, in pixels. */
const PRELOAD = 600;

/**
 * Calls `load` while the element, which sits at the end of a list, is near the screen. Attach it
 * only while there is a page to ask for: each attach reports again, so a short page asks again.
 */
export const nearEnd = (load: () => void): Attachment => (element) => {
    const observer = new IntersectionObserver((entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) load();
    }, { rootMargin: `0px 0px ${PRELOAD}px 0px` });
    observer.observe(element);

    return () => observer.disconnect();
};
