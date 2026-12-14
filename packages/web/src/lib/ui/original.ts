/** The page to open for a remote account or status, which is a web `url` unless it's on `origin`. */
export const originalUrl = (
    url: string | null | undefined,
    origin: string,
): string | undefined => {
    if (url === null || url === undefined) return undefined;

    try {
        const { protocol, origin: other } = new URL(url);
        const web = protocol === "http:" || protocol === "https:";

        return web && other !== new URL(origin).origin ? url : undefined;
    } catch {
        return undefined;
    }
};
