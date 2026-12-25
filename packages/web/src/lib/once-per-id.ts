/** Wraps `run` so that a call does nothing while one for the same id is still running. */
export const oncePerId = <Rest extends unknown[]>(
    run: (id: string, ...rest: Rest) => Promise<void>,
): (id: string, ...rest: Rest) => Promise<void> => {
    const running = new Set<string>();

    return async (id, ...rest) => {
        if (running.has(id)) return;
        running.add(id);

        try {
            // No await before this: Safari only takes a clipboard write while the click is handled.
            await run(id, ...rest);
        } finally {
            running.delete(id);
        }
    };
};
