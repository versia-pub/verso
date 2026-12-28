/**
 * Focuses `target` in a dialog that opens. If some of it, or of its label, is out of view, Close gets focus instead,
 * so that the dialog starts at its top with the focus ring showing.
 */
export const focusOnOpen = (target: HTMLElement | null | undefined): void => {
    const frame = target?.closest(".dialog-frame");
    if (!target || !frame) return;

    // Against the frame, not the window, as a sheet is still below it when this runs.
    const { top, bottom } = (target.closest("label") ?? target).getBoundingClientRect();
    const inView = [frame, target.closest(".dialog-frame__body") ?? frame].every((view) => {
        const box = view.getBoundingClientRect();

        return top >= box.top && bottom <= box.bottom;
    });

    const close = frame.querySelector<HTMLElement>(".dialog-frame__close");
    (inView ? target : close ?? target).focus({ preventScroll: true });
};
