/**
 * `act` for a task that must not run twice at once.
 * @module
 */
import type { Task, Toasts } from "./toasts.ts";

const running = new Set<string>();

/**
 * Runs `run` through `toasts.act`. It does nothing while the same task runs, also as a Retry, and
 * stays out of `act`, which would take a call that does nothing for one that worked.
 */
export const actOnce = async (
    toasts: Pick<Toasts, "act">,
    run: () => Promise<void>,
    task: Task,
): Promise<void> => {
    const key = JSON.stringify([task.what, task.id]);
    if (running.has(key)) return;

    await toasts.act(async () => {
        if (running.has(key)) return;
        running.add(key);

        try {
            // No await before this: a browser only lets a click write to the clipboard.
            await run();
        } finally {
            running.delete(key);
        }
    }, task);
};
