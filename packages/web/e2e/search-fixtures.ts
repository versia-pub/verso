import type { Page } from "@playwright/test";
import { expect, newText, post, tokenOf } from "./fixtures.ts";

export const random = (): string => crypto.randomUUID().slice(0, 8);

export const searchPath = (q: string, type?: "people" | "posts" | "tags"): string =>
    `/explore/search?${new URLSearchParams(type === undefined ? { q } : { q, type })}`;

/** Waits until the server has indexed something that a search for `q` finds. */
export const indexed = async (
    page: Page,
    type: "accounts" | "hashtags" | "statuses",
    q: string,
): Promise<void> => {
    const headers = { Authorization: `Bearer ${await tokenOf(page)}` };

    await expect.poll(async () => {
        const response = await page.request.get("/api/v2/search", {
            headers,
            params: { q, type },
        });

        return (await response.json())[type]?.length;
    }, { timeout: 20_000 }).toBeGreaterThan(0);
};

/** A tag of its own, on a post by `page`'s viewer, once both can be searched for. */
export const taggedPost = async (page: Page): Promise<{ tag: string; text: string }> => {
    const tag = `srch${random()}`;
    const text = newText("Searchable");
    await post(page, await tokenOf(page), `${text} #${tag}`);
    await indexed(page, "hashtags", tag);
    await indexed(page, "statuses", tag);

    return { tag, text };
};
