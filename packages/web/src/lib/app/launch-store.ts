/**
 * Where a launch is kept between visits: one value in IndexedDB.
 * @module
 */

/** One saved value. */
export type LaunchStore = {
    get(): Promise<unknown>;
    set(value: unknown): Promise<void>;
    delete(): Promise<void>;
};

const STORE = "launch";
const KEY = "current";

let opening: Promise<IDBDatabase> | undefined;

const forget = (): void => {
    opening = undefined;
};

/** The database, opened once and shared. A failed open isn't kept, so the next call tries again. */
const open = (): Promise<IDBDatabase> =>
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("verso", 1);

        // No `onblocked`: a blocked open stays pending until the other tab closes its connection.
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const database = request.result;
            database.onclose = forget;
            database.onversionchange = () => {
                database.close();
                forget();
            };
            resolve(database);
        };
    }).catch((thrown: unknown) => {
        forget();
        throw thrown;
    });

/** Runs one request in its own transaction, and resolves once that has committed. */
const run = async <T>(
    mode: IDBTransactionMode,
    act: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> => {
    const database = await open();

    return new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE, mode);
        const request = act(transaction.objectStore(STORE));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = () => reject(transaction.error);
    });
};

/** The browser's saved launch. */
export const launchStore: LaunchStore = {
    get: () => run("readonly", (store) => store.get(KEY)),
    set: async (value) => {
        await run("readwrite", (store) => store.put(value, KEY));
    },
    delete: async () => {
        await run("readwrite", (store) => store.delete(KEY));
    },
};
