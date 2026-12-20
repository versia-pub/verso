import type { Attachment } from "svelte/attachments";

/**
 * An attachment for the cards of the settings page, which calls `onChange` with the `data-section`
 * of the topmost card across a band near the top of the window whenever that changes.
 */
export const sectionSpy = (onChange: (id: string) => void): Attachment<HTMLElement> => {
    const crossing = new Set<HTMLElement>();
    let observer: IntersectionObserver | undefined;
    let current: string | undefined;

    const report = (): void => {
        const [first] = [...crossing].sort((a, b) =>
            a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
        );
        const id = first?.dataset.section;

        if (id === undefined || id === current) return;

        current = id;
        onChange(id);
    };

    return (element) => {
        observer ??= new IntersectionObserver((entries) => {
            for (const { target, isIntersecting } of entries) {
                if (!(target instanceof HTMLElement)) continue;

                if (isIntersecting) crossing.add(target);
                else crossing.delete(target);
            }
            report();
        }, { rootMargin: "-30% 0px -65% 0px" });
        observer.observe(element);

        return () => {
            observer?.unobserve(element);
            crossing.delete(element);
        };
    };
};
