import { Buffer } from "node:buffer";
import { crc32, deflateSync } from "node:zlib";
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

const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(body));

    return Buffer.concat([length, body, checksum]);
};

/** A grey PNG of `width` by `height` pixels. */
export const shaped = (
    width: number,
    height: number,
    name: string,
): ReturnType<typeof png> => {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    // 8 bits of RGB.
    header.set([8, 2], 8);
    // Each row starts with its filter, none.
    const row = Buffer.alloc(1 + 3 * width, 0x80);
    row[0] = 0;

    return {
        name,
        mimeType: "image/png",
        buffer: Buffer.concat([
            Buffer.from("89504e470d0a1a0a", "hex"),
            chunk("IHDR", header),
            chunk("IDAT", deflateSync(Buffer.concat(Array<Buffer>(height).fill(row)))),
            chunk("IEND", Buffer.alloc(0)),
        ]),
    };
};

/** A tenth of a second of silence. */
export const silence = (() => {
    const samples = 800;
    const wav = Buffer.alloc(44 + samples);
    wav.write("RIFF", 0);
    wav.writeUInt32LE(36 + samples, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    // PCM, one channel, 8000 samples a second of one byte each.
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24);
    wav.writeUInt32LE(8000, 28);
    wav.writeUInt16LE(1, 32);
    wav.writeUInt16LE(8, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(samples, 40);
    wav.fill(128, 44);

    return { name: "silence.wav", mimeType: "audio/wav", buffer: wav };
})();

/** Opens a new post with `files` attached, `red` and `blue` by default, and returns its dialog. */
export const withMedia = async (
    page: Page,
    prefix: string,
    files = [red, blue],
    path?: string,
): Promise<Locator> => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await logIn(page, newUsername(prefix));
    if (path !== undefined) await page.goto(path);
    await page.getByRole("button", { name: "New post" }).filter({ visible: true }).first().click();
    const composer = page.getByRole("dialog", { name: "New post" });
    await composer.locator('input[type="file"]').setInputFiles(files);
    await expect(composer.getByRole("button", { name: /^(Image|Audio) \d/ }))
        .toHaveCount(files.length);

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

/** Waits for running animations, since a dialog that is still opening isn't where it ends up. */
export const settled = async (page: Page): Promise<void> => {
    await page.evaluate(() =>
        Promise.allSettled(
            document.getAnimations()
                // One that follows a scroller or repeats forever never finishes.
                .filter((animation) =>
                    animation.timeline instanceof DocumentTimeline &&
                    animation.effect?.getTiming().iterations !== Infinity
                )
                .map((animation) => animation.finished),
        )
    );
};

/** Where `locator` is once popovers and fades have settled. */
export const boxOf = async (
    locator: Locator,
): Promise<{ x: number; y: number; width: number; height: number }> => {
    await expect(locator).toBeVisible();
    await settled(locator.page());
    const box = await locator.boundingBox();
    if (box === null) throw new Error("Not on screen");

    return box;
};
