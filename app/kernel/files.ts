/** A file to store, which can be read from the start as often as needed. */
export type FileSource = {
    /** In bytes. */
    readonly size: number;
    /** Its SHA-256, in lowercase hex, which it is stored under. */
    readonly sha256: string;
    /** Its bytes, from the start. */
    readonly open: () => Promise<ReadableStream<Uint8Array>>;
};

/** `bytes`, as a file to store. */
export const bytesSource = async (bytes: Uint8Array<ArrayBuffer>): Promise<FileSource> => ({
    size: bytes.length,
    sha256: await fileKeyOf(bytes),
    open: () => Promise.resolve(ReadableStream.from([bytes])),
});

/**
 * The part of a file a reader asks for: from `start` to `end`, both included, or its last `suffix`
 * bytes.
 */
export type ByteRange =
    | { readonly start: number; readonly end?: number }
    | { readonly suffix: number };

/** The first and last byte of a part of a file, both included. */
export type Span = { readonly start: number; readonly end: number };

/** Part of a stored file, or all of it, which for an empty file ends at -1. */
export type StoredPart = Span & {
    readonly stream: ReadableStream<Uint8Array>;
    /** The whole file's, in bytes. */
    readonly size: number;
};

/**
 * The bytes `range` asks for of a file of `size` bytes, or all of them without one, or `undefined`
 * if the file has none of those asked for.
 */
export const resolveRange = (size: number, range?: ByteRange): Span | undefined => {
    if (range === undefined) return { start: 0, end: size - 1 };

    const start = "suffix" in range ? Math.max(size - range.suffix, 0) : range.start;
    const end = "suffix" in range ? size - 1 : Math.min(range.end ?? size - 1, size - 1);

    return start <= end ? { start, end } : undefined;
};

/** The bytes of `stream` from `start` to `end`, both included, after which it is cancelled. */
export const sliceStream = (
    stream: ReadableStream<Uint8Array>,
    { start, end }: Span,
): ReadableStream<Uint8Array> => {
    const reader = stream.getReader();
    let offset = 0;

    return new ReadableStream({
        pull: async (controller) => {
            // A pull that gives nothing isn't repeated, so this reads on until it has something.
            while (offset <= end) {
                const { done, value } = await reader.read();
                if (done) throw new Error(`A stored file ended at byte ${offset}, before ${end}`);

                const part = value.subarray(Math.max(start - offset, 0), end + 1 - offset);
                offset += value.length;
                if (part.length > 0) {
                    controller.enqueue(part);
                    break;
                }
            }

            if (offset > end) {
                controller.close();
                await reader.cancel();
            }
        },
        cancel: (reason) => reader.cancel(reason),
    });
};

/**
 * Where uploaded files are stored, each under the SHA-256 of its bytes, so identical files are
 * stored once.
 */
export type FileStore = {
    /** Stores `file`, unless the same file is already stored, and resolves with its key. */
    readonly put: (file: FileSource, mediaType: string) => Promise<string>;
    /** Whether a file is stored under `key`, without reading it. */
    readonly has: (key: string) => Promise<boolean>;
    /** The file stored under `key`, or `undefined` if there is none. */
    readonly get: (key: string) => Promise<ReadableStream<Uint8Array> | undefined>;
    /**
     * The part of the file stored under `key` that `range` asks for, or all of it, or `undefined`
     * if there is none. A `range` outside the file is `unsatisfiable`, with the file's size.
     */
    readonly read: (
        key: string,
        range?: ByteRange,
    ) => Promise<StoredPart | { readonly unsatisfiable: number } | undefined>;
    /**
     * Removes the file stored under `key`, if there is one. Identical uploads share it, so only
     * remove it once nothing refers to its key.
     */
    readonly delete: (key: string) => Promise<void>;
    /**
     * Throws unless Verso can store files there, so a store it can't use stops Verso when it starts
     * rather than at the first upload.
     */
    readonly check: () => Promise<void>;
    /**
     * Where anyone may fetch the file stored under `key`, for a store that serves its files itself,
     * such as a bucket behind a CDN. Without it, Verso serves them.
     */
    readonly publicUrl?: (key: string) => string;
};

/** Whether `key` is one a file could be stored under: a SHA-256, in lowercase hex. */
export const isFileKey = (key: string): boolean => /^[0-9a-f]{64}$/.test(key);

/** Throws unless `key` is a file key, so that no key can name a path outside the store. */
export const checkFileKey = (key: string): void => {
    if (!isFileKey(key)) throw new TypeError(`${JSON.stringify(key)} isn't a file key`);
};

/** Runs `use` once `key` is checked, or rejects if it isn't a file key. */
export const withFileKey = <T>(key: string, use: () => T | Promise<T>): Promise<T> =>
    Promise.try(() => {
        checkFileKey(key);
        return use();
    });

/** The key `bytes` are stored under. */
export const fileKeyOf = async (bytes: Uint8Array<ArrayBuffer>): Promise<string> =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).toHex();

/** Stores files in memory, for tests. */
export const memoryFiles = (): FileStore => {
    const files = new Map<string, Uint8Array<ArrayBuffer>>();

    return {
        put: async (file) => {
            if (!files.has(file.sha256)) {
                files.set(file.sha256, await new Response(await file.open()).bytes());
            }
            return file.sha256;
        },
        has: (key) => withFileKey(key, () => files.has(key)),
        get: (key) =>
            withFileKey(key, () => {
                const bytes = files.get(key);
                return bytes && ReadableStream.from([bytes.slice()]);
            }),
        read: (key, range) =>
            withFileKey(key, () => {
                const bytes = files.get(key);
                if (bytes === undefined) return undefined;

                const size = bytes.length;
                const span = resolveRange(size, range);
                if (span === undefined) return { unsatisfiable: size };

                const stream = ReadableStream.from([bytes.slice(span.start, span.end + 1)]);
                return { stream, size, ...span };
            }),
        delete: (key) => withFileKey(key, () => void files.delete(key)),
        check: () => Promise.resolve(),
    };
};
