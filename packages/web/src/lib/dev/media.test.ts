import { assertEquals, assertRejects } from "@std/assert";
import { createClient } from "../api/mod.ts";
import { mediaAttachment } from "../api/testing.ts";
import { fakeInstance } from "../session/testing.ts";
import { ensureEmoji, uploadPicture, waitFor } from "./media.ts";
import type { PictureOptions } from "./picture.ts";

const patience = { timeoutMs: 200, intervalMs: 1 };
const picture: PictureOptions = { width: 2, height: 2, from: [0, 0, 0], to: [255, 255, 255] };

Deno.test("waiting gives what is there once it is", async () => {
    let calls = 0;

    const found = await waitFor(
        "a thing",
        () => Promise.resolve(++calls < 3 ? undefined : "ready"),
        patience,
    );

    assertEquals(found, "ready");
    assertEquals(calls, 3);
});

Deno.test("waiting gives up, naming what it waited for, after the time limit", async () => {
    await assertRejects(
        () =>
            waitFor("the upload to be processed", () => Promise.resolve(undefined), {
                timeoutMs: 20,
                intervalMs: 5,
            }),
        Error,
        "the upload to be processed",
    );
});

Deno.test("an upload is given once it is processed", async () => {
    let looks = 0;
    const media = (url: string | null) => ({ body: mediaAttachment({ id: "1", url }) });
    const { fetch } = fakeInstance({
        "POST /api/v2/media": media(null),
        "GET /api/v1/media/1": () => media(++looks < 3 ? null : "https://social.example/a.png"),
    });
    const client = createClient("https://social.example", { fetch });

    const upload = await uploadPicture(client, picture, "A fade", patience);

    assertEquals(looks, 3);
    assertEquals(upload.url, "https://social.example/a.png");
});

Deno.test("an emoji the account has isn't made again", async () => {
    const url = "https://social.example/blob.png";
    const { fetch, seen } = fakeInstance({
        "GET /api/v1/custom_emojis": {
            body: [{
                shortcode: "blob",
                url,
                static_url: url,
                visible_in_picker: true,
                category: null,
            }],
        },
    });
    const client = createClient("https://social.example", { fetch });

    assertEquals(await ensureEmoji(client, "blob", picture, patience), "blob");
    assertEquals(seen.length, 1);
});
