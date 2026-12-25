/**
 * What the tests read and remove of the saved launch, and how they launch without the server.
 * @module
 */
import type { Page } from "@playwright/test";
import { expect, logIn, newUsername, post, tokenOf } from "./fixtures.ts";
import { HOME } from "./refresh.ts";

export const VERIFY = "/api/v1/accounts/verify_credentials";
export const INSTANCE = "/api/v2/instance";
export const SERVER = [`**${VERIFY}`, `**${HOME}*`, `**${INSTANCE}`];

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

/** Logs in as a new account with a post on Home for each of `texts`, and waits for it to be saved. */
export const saveHome = async (
    page: Page,
    ...texts: string[]
): Promise<{ username: string; token: string; ids: string[] }> => {
    const username = newUsername("launch");
    await logIn(page, username);
    const token = await tokenOf(page);
    const ids: string[] = [];
    for (const text of texts) {
        // Kept off the public timelines that other tests read.
        ids.push((await post(page, token, text, { visibility: "private" })).id);
    }
    await page.goto("/");
    await expectSaved(page, ...texts);

    return { username, token, ids };
};

/**
 * Reloads with the server out of reach, live socket included, and waits for the account's check to
 * give up. The returned function lets the requests through again, but not the socket.
 */
export const reloadUnreached = async (
    page: Page,
    { socket }: { socket: () => boolean } = { socket: () => false },
): Promise<() => Promise<void>> => {
    await page.routeWebSocket(/\/api\/v1\/streaming/, (route) => {
        if (socket()) route.connectToServer();
        else void route.close();
    });
    for (const glob of SERVER) await page.route(glob, (route) => route.abort());
    let failed = 0;
    page.on("requestfailed", (request) => {
        if (new URL(request.url()).pathname === VERIFY) failed++;
    });

    await page.reload();
    // The check is tried three times, seconds apart.
    await expect.poll(() => failed, { timeout: 10_000 }).toBe(3);

    return async () => {
        for (const glob of SERVER) await page.unroute(glob);
    };
};
