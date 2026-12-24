import { assertEquals, assertRejects } from "@std/assert";
import { encode } from "fast-png";
import { createLocalAccount, createRemoteAccount } from "../accounts/testing.ts";
import { createLocalEmoji } from "../emojis/testing.ts";
import { queues, tasks } from "../queues.ts";
import { schedule } from "../jobs/scheduler.ts";
import { drain } from "../jobs/worker.ts";
import { bytesSource } from "../kernel/files.ts";
import { createNote, postNote } from "../notes/testing.ts";
import { editNote } from "../notes/notes.ts";
import { removeNote } from "../notes/removal.ts";
import type { Settings } from "../config/settings.ts";
import { createTestContext } from "../testing/context.ts";
import { createInstance } from "../instances/testing.ts";
import { attachedTo, attachRemote } from "./attachments.ts";
import { findMedia } from "./media_queries.ts";
import { saveRemoteMedia } from "./remote_cache.ts";
import { enqueueFileCleanup, fileCleanupQueue, removeUnusedMedia } from "./cleanup.ts";
import { upload } from "./uploads.ts";

const hour = 60 * 60 * 1000;

const zip = (n: number) => new Uint8Array([0x50, 0x4b, 0x03, 0x04, n]);

const png = new Uint8Array(encode({
    width: 2,
    height: 2,
    data: new Uint8Array(16).fill(200),
    channels: 4,
}));

const open = async (settings: Partial<Settings> = {}) => {
    const test = await createTestContext({ settings });
    await createLocalAccount(test.ctx, "alice");

    /** The id of a media upload by alice. */
    const uploaded = async (bytes: Uint8Array<ArrayBuffer>) =>
        (await upload(test.ctx, "alice", { file: new Blob([bytes]), mediaType: "application/zip" }))
            .id;

    /** Whether a file is stored under `key`. */
    const kept = async (key: string | null) => {
        if (key === null) return false;

        const stream = await test.ctx.files.get(key);
        await stream?.cancel();
        return stream !== undefined;
    };

    /** Runs the recurring jobs, as the scheduler would after `ms` have passed. */
    const later = async (ms: number) => {
        test.clock.advance(ms);
        await schedule(test.ctx, tasks);
        await drain(test.ctx, queues);
    };

    const post = async (mediaIds: string[]) => {
        const note = await postNote(test.ctx, "alice", {
            text: "Hi",
            format: "text/plain",
            spoilerText: "",
            mediaIds,
        });
        if (note === undefined) throw new Error("Not posted");

        return note.id;
    };

    return { ...test, uploaded, kept, later, post };
};

Deno.test("uploads no one attached are removed a day on, with files no others use", async () => {
    await using test = await open();
    const notes = await test.uploaded(zip(1));
    const picture = await test.uploaded(png);
    await drain(test.ctx, queues);
    const attached = await test.uploaded(zip(2));
    await test.post([attached]);
    const processed = await findMedia(test.ctx, picture);
    test.clock.advance(12 * hour);
    const again = await test.uploaded(zip(1));
    const key = (await findMedia(test.ctx, notes))?.sha256 ?? null;

    await test.later(12 * hour - 1);
    assertEquals((await findMedia(test.ctx, notes))?.id, notes);

    await test.later(1);
    assertEquals(await findMedia(test.ctx, notes), undefined);
    assertEquals(await findMedia(test.ctx, picture), undefined);
    assertEquals(
        await Promise.all(
            [processed?.sha256, processed?.preview_sha256, processed?.upload_sha256]
                .map((each) => test.kept(each ?? null)),
        ),
        [false, false, false],
    );
    assertEquals((await findMedia(test.ctx, attached))?.id, attached);
    // The same file, uploaded since, keeps it stored.
    assertEquals([(await findMedia(test.ctx, again))?.id, await test.kept(key)], [again, true]);

    await test.later(12 * hour);
    assertEquals([await findMedia(test.ctx, again), await test.kept(key)], [undefined, false]);
});

Deno.test("uploads are kept as long as settings say", async () => {
    await using test = await open({ unattachedMs: hour });
    const file = await test.uploaded(zip(1));

    await test.later(hour);

    assertEquals(await findMedia(test.ctx, file), undefined);
});

Deno.test("a deleted note's files can be attached again, until they are removed", async () => {
    await using test = await open();
    const file = await test.uploaded(zip(1));
    await removeNote(test.ctx, await test.post([file]));
    await test.later(hour);

    const redrafted = await test.post([file]);
    await removeNote(test.ctx, redrafted);
    await test.later(24 * hour);

    assertEquals(await findMedia(test.ctx, file), undefined);
});

Deno.test("files are kept a day after an old note lets go of them, not a day after upload", async () => {
    await using test = await open();
    const [first, second] = [await test.uploaded(zip(1)), await test.uploaded(zip(2))];
    const id = await test.post([first, second]);
    await test.later(72 * hour);

    await editNote(test.ctx, "alice", id, { text: "Hi", mediaIds: [second] });
    await test.later(23 * hour);
    assertEquals((await findMedia(test.ctx, first))?.id, first);

    await test.later(hour);
    assertEquals(await findMedia(test.ctx, first), undefined);

    await removeNote(test.ctx, id);
    await test.later(23 * hour);
    assertEquals((await findMedia(test.ctx, second))?.id, second);

    await test.later(hour);
    assertEquals(await findMedia(test.ctx, second), undefined);
});

Deno.test("deleting a note keeps neither other uploads nor remote media for longer", async () => {
    await using test = await open();
    await createInstance(test.ctx, "b.example");
    await createRemoteAccount(test.ctx, "bob", "b.example");
    const unattached = await test.uploaded(zip(1));
    const local = await test.post([await test.uploaded(zip(2))]);
    const remote = await createNote(test.ctx, "bob", {
        instance_id: "b.example",
        remote_id: "note",
    });
    await attachRemote(test.ctx, "b.example", remote.id, [
        { url: "https://b.example/notes.zip", mediaType: "application/zip" },
    ]);
    const [attached] = await attachedTo(test.ctx, remote.id);
    test.clock.advance(24 * hour);

    await removeNote(test.ctx, local);
    await removeNote(test.ctx, remote.id);
    await test.later(0);

    assertEquals(attached?.instance_id, "b.example");
    assertEquals(await findMedia(test.ctx, unattached), undefined);
    assertEquals(await findMedia(test.ctx, attached?.id ?? ""), undefined);
});

Deno.test("files an account or an emoji shows aren't removed", async () => {
    await using test = await open();
    const [avatar, header] = [await test.uploaded(zip(1)), await test.uploaded(zip(2))];
    await test.ctx.db.updateTable("accounts").set({ avatar_id: avatar, header_id: header })
        .execute();
    await createLocalEmoji(test.ctx, "blob");
    await test.ctx.db.updateTable("media").set({ account_id: "alice" }).execute();
    await createLocalEmoji(test.ctx, "other");
    const unused = await test.uploaded(zip(3));

    await test.later(24 * hour);

    const left = await test.ctx.db.selectFrom("media").select("id").execute();
    assertEquals([left.length, left.some((row) => row.id === unused)], [4, false]);
});

Deno.test("a file an account uses as a decoration isn't removed until that use is gone", async () => {
    await using test = await open();
    const file = await test.uploaded(zip(1));
    await test.ctx.db.insertInto("account_decorations")
        .values({ account_id: "alice", kind: "background", position: 0, media_id: file })
        .execute();

    await test.later(24 * hour);
    assertEquals((await findMedia(test.ctx, file))?.id, file);

    await test.ctx.db.deleteFrom("account_decorations").execute();
    await test.later(24 * hour);
    assertEquals(await findMedia(test.ctx, file), undefined);
});

Deno.test("other instances' files nothing uses are removed, and nothing kept under their hash", async () => {
    await using test = await open();
    await createInstance(test.ctx, "b.example");
    await createRemoteAccount(test.ctx, "bob", "b.example");
    const remote = (name: string, sha256?: string) =>
        saveRemoteMedia(test.ctx, "b.example", null, {
            url: `https://b.example/${name}`,
            mediaType: "application/zip",
            sha256,
        });
    const avatar = await remote("avatar.png");
    await test.ctx.db.updateTable("accounts").set({ avatar_id: avatar }).where("id", "=", "bob")
        .execute();
    // Simulates alice uploading the same file just now, before its row is added.
    const key = await test.ctx.files.put(await bytesSource(zip(1)), "application/octet-stream");
    const unused = await remote("notes.zip", key);

    await test.later(24 * hour - 1);
    assertEquals((await findMedia(test.ctx, unused))?.id, unused);

    await test.later(1);
    assertEquals(await findMedia(test.ctx, unused), undefined);
    assertEquals((await findMedia(test.ctx, avatar))?.id, avatar);
    assertEquals(await test.kept(key), true);
});

Deno.test("any number of uploads are removed, a number of batches a run", async () => {
    await using test = await open();
    for (let n = 0; n < 201; n++) await test.uploaded(zip(n));
    test.clock.advance(24 * hour);

    await removeUnusedMedia(test.ctx, 2);
    assertEquals((await test.ctx.db.selectFrom("media").select("id").execute()).length, 1);

    await test.later(0);
    assertEquals(await test.ctx.db.selectFrom("media").select("id").execute(), []);
});

Deno.test("what was uploaded of a picture is removed with it, if a run left it", async () => {
    await using test = await open();
    const picture = await test.uploaded(png);
    await drain(test.ctx, queues);
    // Simulates processing stopping before it removed the original upload.
    const left = await test.ctx.files.put(await bytesSource(png), "image/png");

    await test.later(24 * hour);

    assertEquals([await findMedia(test.ctx, picture), await test.kept(left)], [undefined, false]);
});

Deno.test("a file attached to a note can't be deleted", async () => {
    await using test = await open();
    const file = await test.uploaded(zip(1));
    await test.post([file]);

    await assertRejects(() => test.ctx.db.deleteFrom("media").where("id", "=", file).execute());
});

Deno.test("files no longer used are queued for removal once each", async () => {
    await using test = await createTestContext();

    await enqueueFileCleanup(test.ctx, ["a", null, "b", "a"]);
    await enqueueFileCleanup(test.ctx, [null]);

    const jobs = await test.ctx.db.selectFrom("jobs").select("payload")
        .where("queue", "=", fileCleanupQueue.name).execute();
    assertEquals(jobs, [{ payload: { keys: ["a", "b"] } }]);
});
