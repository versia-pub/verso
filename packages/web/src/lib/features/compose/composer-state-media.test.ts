import { assertEquals } from "@std/assert";
import { FakeTime } from "@std/testing/time";
import { mediaAttachment } from "../../api/testing.ts";
import type { Reply } from "../../session/testing.ts";
import { alice, bob, composer, gate, png } from "./testing.ts";

const upload = "POST /api/v2/media";

Deno.test("files can't be added to a poll", async () => {
    using c = await composer({ routes: { [upload]: { body: mediaAttachment() } } });
    c.state.startPoll();

    await c.state.addFiles([png()]);

    assertEquals(c.messages(), ["Remove the poll to add media."]);
    assertEquals(c.seen, []);
    assertEquals(c.state.draft.media, []);
});

Deno.test("a file the instance doesn't take is said so and left out", async () => {
    using c = await composer({ routes: { [upload]: { body: mediaAttachment({ id: "m2" }) } } });

    await c.state.addFiles([png("big.png", 20 * 1_048_576), png("small.png")]);

    assertEquals(c.messages(), ["Can’t add big.png. It is 20 MB and the limit is 16 MB."]);
    assertEquals(c.state.draft.media.map(({ id }) => id), ["m2"]);
    assertEquals(c.seen.length, 1);
});

Deno.test("files beyond the limit on media are said so and left out", async () => {
    using c = await composer({ routes: { [upload]: { body: mediaAttachment() } } });
    const files = Array.from({ length: 5 }, (_, i) => png(`${i}.png`));

    await c.state.addFiles(files);

    assertEquals(c.messages(), ["Can’t add 4.png. A post holds up to 4 files."]);
    assertEquals(c.seen.length, 4);
});

Deno.test("an uploaded file is added to the draft's media as the account's", async () => {
    using c = await composer({
        routes: {
            [upload]: { body: mediaAttachment({ id: "m7", description: "A cat", type: "image" }) },
        },
    });

    await c.state.addFiles([png()]);

    const [added] = c.state.draft.media;
    assertEquals([added?.id, added?.description, added?.accountId], ["m7", "A cat", "1"]);
    assertEquals(added?.size, png().size);
    assertEquals(c.state.pending, []);
    assertEquals(c.messages(), []);
});

Deno.test("files keep the order they were picked in, whichever upload ends first", async () => {
    const [first, second, third] = [gate<Reply>(), gate<Reply>(), gate<Reply>()];
    const answers = [first, second, third].values();
    using c = await composer({
        routes: { [upload]: () => answers.next().value?.promise ?? { status: 500 } },
    });

    const adding = c.state.addFiles([png("0.png"), png("1.png")]);
    const later = c.state.addFiles([png("2.png")]);
    third.open({ body: mediaAttachment({ id: "m2" }) });
    await later;
    second.open({ body: mediaAttachment({ id: "m1" }) });
    first.open({ body: mediaAttachment({ id: "m0" }) });
    await adding;

    assertEquals(c.state.draft.media.map(({ id }) => id), ["m0", "m1", "m2"]);
});

Deno.test("a file picked after another has uploaded goes after it", async () => {
    const answers = ["m0", "m1"].values();
    using c = await composer({
        routes: { [upload]: () => ({ body: mediaAttachment({ id: answers.next().value }) }) },
    });

    await c.state.addFiles([png("0.png")]);
    await c.state.addFiles([png("1.png")]);

    assertEquals(c.state.draft.media.map(({ id }) => id), ["m0", "m1"]);
});

Deno.test("a file being uploaded is pending until the upload ends", async () => {
    const held = gate<Reply>();
    using c = await composer({ routes: { [upload]: () => held.promise } });

    const adding = c.state.addFiles([png("cat.png")]);

    const [pending] = c.state.pending;
    assertEquals([pending?.name, pending?.type, pending?.stage], [
        "cat.png",
        "image/png",
        "uploading",
    ]);
    assertEquals(pending?.size, png().size);
    assertEquals(pending?.preview.startsWith("blob:"), true);

    held.open({ body: mediaAttachment() });
    await adding;

    assertEquals(c.state.pending, []);
    assertEquals(c.state.draft.media.length, 1);
});

Deno.test("a failed upload is said so, and leaves the draft as it was", async () => {
    using c = await composer({
        routes: { [upload]: { status: 413, body: { error: "Too large" } } },
    });

    await c.state.addFiles([png("cat.png")]);

    assertEquals(c.messages(), ["Couldn’t upload cat.png. It is too large for this server."]);
    assertEquals(c.state.draft.media, []);
    assertEquals(c.state.pending, []);
});

Deno.test("an upload stopped by destroy says nothing", async () => {
    const held = gate<Reply>();
    using c = await composer({ routes: { [upload]: () => held.promise } });

    const adding = c.state.addFiles([png()]);
    c.state.destroy();
    await adding;

    assertEquals(c.messages(), []);
    assertEquals(c.state.pending, []);
    assertEquals(c.state.draft.media, []);
});

/** Stubs the object URLs, which are numbered, and records the ones revoked. */
const stubObjectUrls = (): Disposable & { readonly revoked: string[] } => {
    const { createObjectURL, revokeObjectURL } = URL;
    const revoked: string[] = [];
    let count = 0;
    URL.createObjectURL = () => `blob:test/${count++}`;
    URL.revokeObjectURL = (url) => void revoked.push(url);

    return {
        revoked,
        [Symbol.dispose]: () => {
            URL.createObjectURL = createObjectURL;
            URL.revokeObjectURL = revokeObjectURL;
        },
    };
};

Deno.test("a file the server is still processing is pending as processing", async () => {
    using time = new FakeTime();
    using c = await composer({
        routes: { [upload]: { body: mediaAttachment({ url: null }) } },
    });

    void c.state.addFiles([png()]);
    await time.tickAsync(0);

    assertEquals(c.state.pending.map(({ stage }) => stage), ["processing"]);
});

Deno.test("cancelling an upload stops only that one, at once, and says nothing", async () => {
    using time = new FakeTime();
    using urls = stubObjectUrls();
    let checks = 0;
    using c = await composer({
        routes: {
            [upload]: { body: mediaAttachment({ id: "m1", url: null }) },
            "GET /api/v1/media/m1": () => {
                checks++;

                return { body: mediaAttachment({ id: "m1" }) };
            },
        },
    });
    const adding = c.state.addFiles([png("a.png"), png("b.png")]);
    await time.tickAsync(0);

    c.state.cancelUpload(c.state.pending[0]?.key ?? "");
    assertEquals(c.state.pending.map(({ name }) => name), ["b.png"]);

    await time.tickAsync(1000);
    await adding;

    assertEquals(checks, 1);
    assertEquals(c.state.draft.media.length, 1);
    assertEquals(urls.revoked.toSorted(), ["blob:test/0", "blob:test/1"]);
    assertEquals(c.messages(), []);
});

Deno.test("the preview of a file is freed once its upload succeeds", async () => {
    using urls = stubObjectUrls();
    using c = await composer({ routes: { [upload]: { body: mediaAttachment() } } });

    await c.state.addFiles([png()]);

    assertEquals(urls.revoked, ["blob:test/0"]);
});

Deno.test("the preview of a file is freed once its upload fails", async () => {
    using urls = stubObjectUrls();
    using c = await composer({
        routes: { [upload]: { status: 413, body: { error: "Too large" } } },
    });

    await c.state.addFiles([png()]);

    assertEquals(urls.revoked, ["blob:test/0"]);
});

Deno.test("destroy frees the preview of a file still being uploaded", async () => {
    using urls = stubObjectUrls();
    const held = gate<Reply>();
    using c = await composer({ routes: { [upload]: () => held.promise } });

    const adding = c.state.addFiles([png()]);
    const revokedBefore = urls.revoked.length;
    c.state.destroy();

    assertEquals(revokedBefore, 0);
    assertEquals(urls.revoked.includes("blob:test/0"), true);
    await adding;
});

Deno.test("a file uploaded before the account was switched is added as the account it was uploaded as", async () => {
    const held = gate<Reply>();
    using c = await composer({
        accounts: [alice, bob],
        routes: { [upload]: () => held.promise },
    });

    const adding = c.state.addFiles([png()]);
    c.state.switchAccount("2");
    held.open({ body: mediaAttachment({ id: "m3" }) });
    await adding;

    assertEquals(c.state.accountId, "2");
    assertEquals(c.state.draft.media.map(({ id, accountId }) => [id, accountId]), [["m3", "1"]]);
});

Deno.test("a Retry uploads the file again, but not once the composer has closed", async () => {
    const answers = [{ status: 500 }, { body: mediaAttachment({ id: "m2" }) }, { status: 500 }];
    using c = await composer({ routes: { [upload]: () => answers.shift() ?? { status: 500 } } });
    await c.state.addFiles([png("cat.png")]);
    const failed = c.messages();

    await c.retry();
    const uploaded = c.state.draft.media.map(({ id }) => id);
    await c.state.addFiles([png("dog.png")]);
    c.state.destroy();
    await c.retry();

    assertEquals([failed, uploaded], [["Couldn’t upload cat.png."], ["m2"]]);
    assertEquals(c.seen.length, 3);
});

Deno.test("a Retry uploads every file that failed under the same name", async () => {
    const answers = [
        { status: 500 },
        { status: 500 },
        { body: mediaAttachment({ id: "m1" }) },
        { body: mediaAttachment({ id: "m2" }) },
    ];
    using c = await composer({ routes: { [upload]: () => answers.shift() ?? { status: 500 } } });
    await c.state.addFiles([png("image.png"), png("image.png")]);

    await c.retry();

    assertEquals(c.state.draft.media.length, 2);
    assertEquals(c.seen.length, 4);
});
