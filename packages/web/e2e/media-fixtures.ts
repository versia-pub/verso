import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newUsername } from "./fixtures.ts";

const png = (base64: string, name: string) => ({
    name,
    mimeType: "image/png",
    buffer: Buffer.from(base64, "base64"),
});

export const red = png(
    "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAMUlEQVR4nGM4oaFBU8QwasFoEI2motF8MFpUjJamo/XBaJU52qoYbReNNh01hkg+AAAaNmA9dI8oKQAAAABJRU5ErkJggg==",
    "red.png",
);
export const blue = png(
    "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAMUlEQVR4nGPQ0DhBU8QwasFoEI2motF8MFpUjJamo/XBaJU52qoYbReNNh01hkg+AAAZ62A9hOlgiQAAAABJRU5ErkJggg==",
    "blue.png",
);

/** Opens a new post with `red` and `blue` attached, and returns the composer dialog. */
export const withMedia = async (page: Page, prefix: string): Promise<Locator> => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await logIn(page, newUsername(prefix));
    await page.getByRole("button", { name: "New post" }).filter({ visible: true }).first().click();
    const composer = page.getByRole("dialog", { name: "New post" });
    await composer.locator('input[type="file"]').setInputFiles([red, blue]);
    await expect(composer.getByRole("button", { name: /^Image \d/ })).toHaveCount(2);

    return composer;
};

/** Uploads `red` through the API with a description, and returns its id once it is processed. */
export const uploadRed = async (
    page: Page,
    token: string,
    description = "A red square",
): Promise<string> => {
    const headers = { Authorization: `Bearer ${token}` };
    const response = await page.request.post("/api/v2/media", {
        headers,
        multipart: { file: red, description },
    });
    expect(response.ok(), await response.text()).toBe(true);

    const { id } = await response.json();
    // It answers 206 until the media is processed.
    await expect.poll(async () =>
        (await page.request.get(`/api/v1/media/${id}`, { headers })).status()
    ).toBe(200);

    return id;
};
