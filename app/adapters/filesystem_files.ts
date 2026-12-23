import { getLogger } from "@logtape/logtape";
import {
    checkFileKey,
    type FileStore,
    resolveRange,
    sliceStream,
    withFileKey,
} from "../kernel/files.ts";

/**
 * Where in `root` the file stored under `key` is: in a directory named for its first two digits.
 */
const pathOf = (root: string, key: string) => `${root}/${key.slice(0, 2)}/${key}`;

/** Where in `root` files are written before they are moved into place. */
const tempOf = (root: string) => `${root}/tmp`;

/** Whether `path` exists. If Verso can't tell, writing it will fail and say why. */
const exists = (path: string) => Deno.stat(path).then(() => true, () => false);

/** The file at `path`, open for reading, or `undefined` if there is none. */
const openIfThere = async (path: string) => {
    try {
        return await Deno.open(path);
    } catch (error) {
        if (error instanceof Deno.errors.NotFound) return undefined;
        throw error;
    }
};

/**
 * Stores files in the directory `root`. Each is written to a file of its own inside it, then moved
 * into place, so a file is either all there or not there at all. Moving it within `root` keeps it
 * on one filesystem, which moving it from the system's temporary directory might not.
 */
export const filesystemFiles = (root: string): FileStore => ({
    put: async (file) => {
        const key = file.sha256;
        checkFileKey(key);

        const path = pathOf(root, key);
        if (await exists(path)) return key;

        await Deno.mkdir(tempOf(root), { recursive: true });
        await Deno.mkdir(`${root}/${key.slice(0, 2)}`, { recursive: true });

        const temp = await Deno.makeTempFile({ dir: tempOf(root) });
        try {
            await Deno.writeFile(temp, await file.open());
            await Deno.rename(temp, path);
        } catch (error) {
            await Deno.remove(temp).catch((removeError) => {
                getLogger(["verso", "kernel"]).warning("Couldn't remove {temp}: {error}", {
                    temp,
                    error: removeError,
                });
            });
            throw error;
        }

        return key;
    },
    has: (key) => withFileKey(key, () => exists(pathOf(root, key))),
    get: async (key) => {
        checkFileKey(key);
        return (await openIfThere(pathOf(root, key)))?.readable;
    },
    read: async (key, range) => {
        checkFileKey(key);
        const file = await openIfThere(pathOf(root, key));
        if (file === undefined) return undefined;

        try {
            const { size } = await file.stat();
            const span = resolveRange(size, range);
            if (span === undefined) {
                file.close();
                return { unsatisfiable: size };
            }

            await file.seek(span.start, Deno.SeekMode.Start);
            // The stream starts where it sought to, and closes the file when done or cancelled.
            const stream = sliceStream(file.readable, { start: 0, end: span.end - span.start });
            return { stream, size, ...span };
        } catch (error) {
            file.close();
            throw error;
        }
    },
    delete: async (key) => {
        checkFileKey(key);
        try {
            await Deno.remove(pathOf(root, key));
        } catch (error) {
            if (!(error instanceof Deno.errors.NotFound)) throw error;
        }
    },
    // Creates `root` if it doesn't exist, and writes a file to it.
    check: async () => {
        await Deno.mkdir(tempOf(root), { recursive: true });
        await Deno.remove(await Deno.makeTempFile({ dir: tempOf(root) }));
    },
});
