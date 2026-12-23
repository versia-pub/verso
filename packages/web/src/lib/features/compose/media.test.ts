import { assertEquals, assertRejects } from "@std/assert";
import type { MediaAttachment } from "../../api/mod.ts";
import { mediaAttachment } from "../../api/testing.ts";
import { type MediaApi, Uploads } from "./media.ts";

const pending = mediaAttachment({ url: null, preview_url: null });

/** Uploads whose `get` answers from `gets` in turn, with the waits they made in `sleeps`. */
const setup = (
    first: MediaAttachment,
    gets: (MediaAttachment | Error)[] = [],
    onGet: () => void = () => {},
) => {
    const sleeps: number[] = [];
    const calls: string[] = [];
    const signals: (AbortSignal | undefined)[] = [];
    const api: MediaApi = {
        upload: (upload, options) => {
            signals.push(options?.signal);
            calls.push(`upload ${upload.description}`);

            return Promise.resolve(first);
        },
        get: (id, options) => {
            signals.push(options?.signal);
            calls.push(`get ${id}`);
            onGet();
            const next = gets.shift();
            if (next === undefined) return Promise.resolve(pending);

            return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
        },
        update: (id, changes) => {
            calls.push(`update ${id} ${changes.description} ${changes.focus}`);

            return Promise.resolve(first);
        },
        delete: (id) => {
            calls.push(`delete ${id}`);

            return Promise.resolve();
        },
    };
    const uploads = new Uploads(api, (ms) => {
        sleeps.push(ms / 1000);

        return Promise.resolve();
    });

    return { uploads, sleeps, calls, signals };
};

Deno.test("an upload that is processed at once isn't polled", async () => {
    const done = mediaAttachment();
    const { uploads, sleeps, calls } = setup(done);

    assertEquals(await uploads.upload(new Blob(["x"]), { description: "A cat" }), done);
    assertEquals(sleeps, []);
    assertEquals(calls, ["upload A cat"]);
});

Deno.test("an upload is polled with growing waits until it is processed", async () => {
    const done = mediaAttachment();
    const { uploads, sleeps } = setup(pending, [pending, done]);

    assertEquals(await uploads.upload(new Blob(["x"])), done);
    assertEquals(sleeps, [1, 2]);
});

Deno.test("an upload is polled for as long as it is processed, at most 8 seconds apart", async () => {
    const done = mediaAttachment();
    const { uploads, sleeps } = setup(pending, [...Array(500).fill(pending), done]);

    assertEquals(await uploads.upload(new Blob(["x"])), done);
    assertEquals(sleeps.slice(0, 5), [1, 2, 4, 8, 8]);
    assertEquals(sleeps.length, 501);
    assertEquals(Math.max(...sleeps), 8);
});

Deno.test("aborting stops the polling", async () => {
    const controller = new AbortController();
    const { uploads, calls } = setup(pending);
    const uploading = uploads.upload(new Blob(["x"]), { signal: controller.signal });
    controller.abort();

    await assertRejects(() => uploading);
    assertEquals(calls.filter((call) => call.startsWith("get")), []);
});

Deno.test("a server error while polling is thrown", async () => {
    const { uploads } = setup(pending, [new Error("Gone")]);

    await assertRejects(() => uploads.upload(new Blob(["x"])), Error, "Gone");
});

Deno.test("describing and removing go to the server", async () => {
    const { uploads, calls } = setup(mediaAttachment());

    await uploads.describe("m1", "A dog", null);
    await uploads.remove("m1");

    assertEquals(calls, ["update m1 A dog undefined", "delete m1"]);
});

Deno.test("describing sends the focus as x,y", async () => {
    const { uploads, calls } = setup(mediaAttachment());

    await uploads.describe("m1", "A dog", { x: -0.5, y: 0.25 });

    assertEquals(calls, ["update m1 A dog -0.5,0.25"]);
});

Deno.test("an upload with a signal already aborted makes no request", async () => {
    const { uploads, calls } = setup(pending);

    await assertRejects(() => uploads.upload(new Blob(["x"]), { signal: AbortSignal.abort() }));
    assertEquals(calls, []);
});

Deno.test("aborting during a check stops before the next poll", async () => {
    const controller = new AbortController();
    const { uploads, sleeps, calls } = setup(pending, [], () => controller.abort());

    await assertRejects(() => uploads.upload(new Blob(["x"]), { signal: controller.signal }));
    assertEquals(calls.filter((call) => call.startsWith("get")).length, 1);
    assertEquals(sleeps, [1]);
});

Deno.test("the caller's signal goes to the upload and to each check", async () => {
    const controller = new AbortController();
    const { uploads, signals } = setup(pending, [pending, mediaAttachment()]);

    await uploads.upload(new Blob(["x"]), { signal: controller.signal });

    assertEquals(signals, [controller.signal, controller.signal, controller.signal]);
});

Deno.test("onProcessing is called once, when the server has the file and is still processing it", async () => {
    const { uploads } = setup(pending, [pending, mediaAttachment()]);
    let calls = 0;

    await uploads.upload(new Blob(["x"]), { onProcessing: () => calls++ });

    assertEquals(calls, 1);
});

Deno.test("onProcessing isn't called for an upload that is processed at once", async () => {
    const { uploads } = setup(mediaAttachment());
    let calls = 0;

    await uploads.upload(new Blob(["x"]), { onProcessing: () => calls++ });

    assertEquals(calls, 0);
});
