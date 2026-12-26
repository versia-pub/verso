/** A loader that calls `load` once, with the first caller's arguments, and again only after it fails. */
export const shared = <Args extends unknown[], T>(
    load: (...args: Args) => Promise<T>,
): (...args: Args) => Promise<T> => {
    let loaded: Promise<T> | undefined;

    return (...args) => {
        loaded ??= load(...args).catch((error: unknown) => {
            loaded = undefined;
            throw error;
        });

        return loaded;
    };
};
