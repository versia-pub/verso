/**
 * What the tests read and remove of the saved launch.
 * @module
 */
import type { Page } from "@playwright/test";
import { expect } from "./fixtures.ts";

type SavedLaunch = {
    account: { username: string };
    home: { content: string }[];
};

/** The saved launch, read without creating its database. */
export const savedLaunch = (page: Page): Promise<SavedLaunch | undefined> =>
    page.evaluate(async () => {
        const databases = await indexedDB.databases();
        if (!databases.some(({ name }) => name === "verso")) return undefined;

        const database = await new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open("verso");
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });

        try {
            return await new Promise<SavedLaunch | undefined>((resolve, reject) => {
                const request = database.transaction("launch").objectStore("launch").get("current");
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
        } finally {
            database.close();
        }
    });

/** Waits until the saved launch holds every one of `texts` on Home. */
export const expectSaved = async (page: Page, ...texts: string[]): Promise<void> => {
    await expect.poll(async () => {
        const home = (await savedLaunch(page))?.home ?? [];

        return texts.filter((text) => home.some(({ content }) => content.includes(text)));
    }, { timeout: 10_000 }).toEqual(texts);
};

/** Leaves the app and deletes the saved launch, so the next visit has only the server to go on. */
export const forgetLaunch = async (page: Page): Promise<void> => {
    // A page without the app, which would otherwise save again.
    await page.goto("/health");
    await page.evaluate(() =>
        new Promise<void>((resolve, reject) => {
            const request = indexedDB.open("verso");
            // A launch that never opened the database has nothing to delete.
            request.onupgradeneeded = () => request.transaction?.abort();
            request.onerror = () =>
                request.error?.name === "AbortError" ? resolve() : reject(request.error);
            request.onsuccess = () => {
                const database = request.result;
                const transaction = database.transaction("launch", "readwrite");
                transaction.objectStore("launch").delete("current");
                transaction.oncomplete = () => {
                    database.close();
                    resolve();
                };
                transaction.onabort = () => reject(transaction.error);
            };
        })
    );
};
