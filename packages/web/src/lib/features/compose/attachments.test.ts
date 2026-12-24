import { assertEquals } from "@std/assert";
import { ApiError, type MediaAttachment } from "../../api/mod.ts";
import { mediaAttachment } from "../../api/testing.ts";
import {
    checkFile,
    defaultPollDuration,
    draftMedia,
    emptyPoll,
    moved,
    placed,
    pollDurations,
    rehost,
    undescribed,
    uploadFailure,
} from "./attachments.ts";
import { emptyDraft } from "./drafts.ts";
import { composeLimits } from "./limits.ts";

const limits = {
    ...composeLimits(undefined),
    mediaAttachments: 2,
    imageSizeLimit: 2_097_152,
    videoSizeLimit: 10_485_760,
};
const png = { name: "cat.png", type: "image/png", size: 1000 };

for (
    const [failure, message] of [
        [413, "Couldn't upload cat.png: it is too large for this server."],
        [422, "Couldn't upload cat.png: this server can't process it. Try another file."],
        [500, "Couldn't upload cat.png. Try again."],
        [undefined, "Couldn't upload cat.png. Try again."],
    ] as const
) {
    Deno.test(`an upload that fails with ${failure ?? "no answer"} says what to do, without the server's words`, () => {
        const thrown = failure === undefined
            ? new TypeError("Failed to fetch")
            : new ApiError(failure, "Validation failed", "Bad header", undefined);

        assertEquals(uploadFailure("cat.png", thrown), message);
    });
}

Deno.test("a file within every limit is fine", () => {
    assertEquals(checkFile(png, limits, 1), undefined);
});

Deno.test("a file is refused when the post is full, naming the file", () => {
    assertEquals(checkFile(png, limits, 2)?.includes("cat.png"), true);
    assertEquals(checkFile(png, limits, 3) !== undefined, true);
});

Deno.test("a type the server doesn't list is refused, and any type is fine when none are listed", () => {
    const only = { ...limits, supportedMimeTypes: ["image/jpeg"] };

    assertEquals(checkFile(png, only, 0)?.includes("cat.png"), true);
    assertEquals(checkFile({ ...png, type: "image/jpeg" }, only, 0), undefined);
    assertEquals(checkFile({ ...png, type: "text/x-odd" }, limits, 0), undefined);
});

Deno.test("any type is fine when the server lists */*, even one the browser doesn't know", () => {
    const any = { ...limits, supportedMimeTypes: ["image/png", "*/*"] };

    for (const type of ["application/zip", ""]) {
        assertEquals(checkFile({ ...png, type }, any, 0), undefined, type);
    }
});

Deno.test("images and other files have their own size limits, which the message states", () => {
    const exact = { ...png, size: 2_097_152 };

    assertEquals(checkFile(exact, limits, 0), undefined);
    assertEquals(
        checkFile({ ...exact, size: 2_097_153 }, limits, 0),
        "Can't add cat.png: it is 2 MB and the limit is 2 MB.",
    );
    assertEquals(
        checkFile({ name: "a.mp4", type: "video/mp4", size: 5_242_880 }, limits, 0),
        undefined,
    );
    assertEquals(
        checkFile({ name: "a.mp4", type: "video/mp4", size: 11_534_336 }, limits, 0),
        "Can't add a.mp4: it is 11 MB and the limit is 10 MB.",
    );
});

Deno.test("poll durations are the presets within the instance's range", () => {
    const some = { ...limits, pollMinExpiry: 1_800, pollMaxExpiry: 86_400 };

    assertEquals(pollDurations(some).map(({ seconds }) => seconds), [
        1_800,
        3_600,
        21_600,
        43_200,
        86_400,
    ]);
    assertEquals(pollDurations(some)[0]?.label, "30 minutes");
    assertEquals(pollDurations(limits).at(-1)?.label, "7 days");
    assertEquals(pollDurations({ ...limits, pollMinExpiry: 1_000, pollMaxExpiry: 2_000 }), [
        { seconds: 1_800, label: "30 minutes" },
    ]);
});

Deno.test("when no preset fits, the only duration is the minimum", () => {
    const odd = { ...limits, pollMinExpiry: 400, pollMaxExpiry: 500 };

    assertEquals(pollDurations(odd), [{ seconds: 400, label: "7 minutes" }]);
    assertEquals(
        pollDurations({ ...odd, pollMinExpiry: 60, pollMaxExpiry: 90 })[0]?.label,
        "1 minute",
    );
    assertEquals(
        pollDurations({ ...limits, pollMinExpiry: 10, pollMaxExpiry: 20 }).map(({ label }) =>
            label
        ),
        ["1 minute"],
    );
});

Deno.test("a duration a draft holds is offered too, within the range, in its largest unit", () => {
    assertEquals(
        pollDurations(limits, 400).find(({ seconds }) => seconds === 400)?.label,
        "7 minutes",
    );
    assertEquals(pollDurations(limits, 7_200).map(({ seconds }) => seconds).slice(2, 5), [
        3_600,
        7_200,
        21_600,
    ]);
    assertEquals(pollDurations(limits, 7_200)[3]?.label, "2 hours");
    assertEquals(
        pollDurations(limits, 172_800).find(({ seconds }) => seconds === 172_800)?.label,
        "2 days",
    );
    const wide = { ...limits, pollMinExpiry: 600, pollMaxExpiry: 2_592_000 };

    assertEquals(pollDurations(wide, 600)[0], { seconds: 600, label: "10 minutes" });
    assertEquals(pollDurations(wide, 600).slice(1), pollDurations(wide));
    assertEquals(pollDurations(limits, 3_600), pollDurations(limits));
    assertEquals(pollDurations(limits, limits.pollMaxExpiry + 1), pollDurations(limits));
    assertEquals(pollDurations(limits, limits.pollMinExpiry - 1), pollDurations(limits));
});

Deno.test("the default duration is one day, or the nearest offered", () => {
    assertEquals(defaultPollDuration(limits), 86_400);
    assertEquals(defaultPollDuration({ ...limits, pollMaxExpiry: 21_600 }), 21_600);
    assertEquals(defaultPollDuration({ ...limits, pollMinExpiry: 259_200 }), 259_200);
});

Deno.test("a new poll has two blank options, a single choice and the default duration", () => {
    assertEquals(emptyPoll(limits), { options: ["", ""], expiresIn: 86_400, multiple: false });
});

Deno.test("an attachment becomes draft media for the account that uploaded it", () => {
    assertEquals(draftMedia(mediaAttachment({ description: "A cat" }), "7"), {
        id: "m1",
        description: "A cat",
        previewUrl: "https://social.example/media/m1-small.png",
        type: "image",
        url: "https://social.example/media/m1.png",
        accountId: "7",
        focus: null,
    });
    assertEquals(draftMedia(mediaAttachment({ description: null }), "7").description, "");
    assertEquals(draftMedia(mediaAttachment(), "7", 9_000).size, 9_000);
    assertEquals(draftMedia(mediaAttachment(), "7", 0).size, 0);
});

Deno.test("draft media keeps the focus the server has, or none", () => {
    const meta = { focus: { x: 0.5, y: -0.25 } } as MediaAttachment["meta"];

    assertEquals(draftMedia(mediaAttachment({ meta }), "7").focus, { x: 0.5, y: -0.25 });
    assertEquals(draftMedia(mediaAttachment({ meta: {} }), "7").focus, null);
});

Deno.test("an item moves to another index, within the list", () => {
    const items = ["a", "b", "c", "d"];

    assertEquals(moved(items, 0, 2), ["b", "c", "a", "d"]);
    assertEquals(moved(items, 3, 0), ["d", "a", "b", "c"]);
    assertEquals(moved(items, 1, 99), ["a", "c", "d", "b"]);
    assertEquals(moved(items, 2, -5), ["c", "a", "b", "d"]);
    assertEquals(moved(["a", "b", "c"], 2, -1), ["c", "a", "b"]);
    assertEquals(items, ["a", "b", "c", "d"]);
});

Deno.test("moving an item nowhere, or one that isn't there, keeps the order in a copy", () => {
    const items = ["a", "b", "c"];

    assertEquals(moved(items, 1, 1), items);
    assertEquals(moved(items, -1, 0), items);
    assertEquals(moved(items, 3, 0), items);
    assertEquals(moved([], 0, 0), []);
    assertEquals(moved(items, 1, 1) === items, false);
});

Deno.test("media with a blank description is counted", () => {
    const item = (id: string, description: string) =>
        draftMedia(mediaAttachment({ id, description }), "1");
    const draft = {
        ...emptyDraft("public"),
        media: [item("a", ""), item("b", "  "), item("c", "Cat")],
    };

    assertEquals(undescribed(draft), 2);
});

const mine = draftMedia(mediaAttachment({ id: "a" }), "1");
const theirs = (id: string) =>
    draftMedia(mediaAttachment({ id, description: `d${id}`, url: `https://x.example/${id}` }), "2");

Deno.test("rehosting leaves the poster's own media alone and replaces the rest in order", async () => {
    const uploads: string[] = [];
    const result = await rehost(
        [theirs("x"), mine, theirs("y")],
        "1",
        (_blob, description) => {
            uploads.push(description);

            return Promise.resolve(mediaAttachment({ id: `new-${description}` }));
        },
        () => Promise.resolve(new Blob(["f"])),
    );

    assertEquals(result.media.map(({ id }) => id), ["new-dx", "a", "new-dy"]);
    assertEquals(result.media.map(({ accountId }) => accountId), ["1", "1", "1"]);
    assertEquals(uploads.sort(), ["dx", "dy"]);
    assertEquals(result.dropped, 0);
});

Deno.test("rehosted media has the size of the file uploaded again", async () => {
    const result = await rehost(
        [theirs("x")],
        "1",
        () => Promise.resolve(mediaAttachment({ id: "new" })),
        () => Promise.resolve(new Blob(["four"])),
    );

    assertEquals(result.media.map(({ size }) => size), [4]);
});

Deno.test("rehosted media keeps the focus it had", async () => {
    const focus = { x: -0.5, y: 0.5 };
    const result = await rehost(
        [{ ...theirs("x"), focus }],
        "1",
        () => Promise.resolve(mediaAttachment({ id: "new" })),
        () => Promise.resolve(new Blob()),
    );

    assertEquals(result.media.map((item) => [item.id, item.focus]), [["new", focus]]);
});

Deno.test("media that can't be fetched is dropped and counted", async () => {
    const result = await rehost(
        [theirs("x"), mine, theirs("y")],
        "1",
        () => Promise.resolve(mediaAttachment({ id: "new" })),
        (url) =>
            url.endsWith("/x") ? Promise.reject(new Error("404")) : Promise.resolve(new Blob()),
    );

    assertEquals(result.media.map(({ id }) => id), ["a", "new"]);
    assertEquals(result.dropped, 1);
});

Deno.test("a failed upload is reported while the other uploads are kept, in order", async () => {
    const result = await rehost(
        [theirs("x"), mine, theirs("y")],
        "1",
        (_blob, description) =>
            description === "dx"
                ? Promise.reject(new Error("Too big"))
                : Promise.resolve(mediaAttachment({ id: `new-${description}` })),
        () => Promise.resolve(new Blob()),
    );

    assertEquals(result.media.map(({ id }) => id), ["x", "a", "new-dy"]);
    assertEquals(result.media.map(({ accountId }) => accountId), ["2", "1", "1"]);
    assertEquals((result.error as Error).message, "Too big");
    assertEquals(result.dropped, 0);
});

Deno.test("an upload that fails without a reason still reports an error, beside a drop", async () => {
    const result = await rehost(
        [theirs("x"), theirs("y")],
        "1",
        () => Promise.reject(undefined),
        (url) =>
            url.endsWith("/x") ? Promise.reject(new Error("404")) : Promise.resolve(new Blob()),
    );

    assertEquals(result.media.map(({ id }) => id), ["y"]);
    assertEquals(result.dropped, 1);
    assertEquals((result.error as Error).message, "The upload failed");
});

Deno.test("no error is reported when every upload succeeds", async () => {
    const result = await rehost(
        [theirs("x")],
        "1",
        () => Promise.resolve(mediaAttachment({ id: "new" })),
        () => Promise.resolve(new Blob()),
    );

    assertEquals(result.error, undefined);
});

Deno.test("an upload goes after the media picked before it, wherever they are", () => {
    const item = (id: string) => draftMedia(mediaAttachment({ id }), "1");
    const picked = new Map([["a", 0], ["b", 1], ["c", 2]]);
    const ids = (kept: string[], added: string) =>
        placed(kept.map(item), item(added), picked).map(({ id }) => id);

    assertEquals(ids([], "a"), ["a"]);
    assertEquals(ids(["a"], "b"), ["a", "b"]);
    assertEquals(ids(["b", "c"], "a"), ["a", "b", "c"]);
    assertEquals(ids(["a", "c"], "b"), ["a", "b", "c"]);
    // The user moved c to the front, where it stays.
    assertEquals(ids(["c", "a"], "b"), ["c", "a", "b"]);
    // Media that was in the draft before has no turn and stays in front.
    assertEquals(ids(["old", "b"], "a"), ["old", "a", "b"]);
    assertEquals(ids(["old", "a"], "unknown"), ["old", "a", "unknown"]);
});
