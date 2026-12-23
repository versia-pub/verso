import { type FileStore, memoryFiles } from "../kernel/files.ts";

/**
 * A file store that loses each file the first time it is stored, as cleanup may remove a file
 * between it being stored and the transaction that starts using it.
 */
export const forgetfulFiles = (): FileStore => {
    const files = memoryFiles();
    const lost = new Set<string>();

    return {
        ...files,
        put: async (file, mediaType) => {
            const key = await files.put(file, mediaType);
            if (!lost.has(key)) {
                lost.add(key);
                await files.delete(key);
            }

            return key;
        },
    };
};
