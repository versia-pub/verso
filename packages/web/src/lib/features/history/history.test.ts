import { assertEquals } from "@std/assert";
import type { StatusEdit } from "../../api/mod.ts";
import { historyRows, onlyLatest } from "./history.ts";

const version = (content: string, fields: Partial<StatusEdit> = {}): StatusEdit => ({
    content,
    spoiler_text: "",
    sensitive: false,
    created_at: "2026-03-01T10:00:00.000Z",
    // Neither function reads the author.
    account: {} as StatusEdit["account"],
    media_attachments: [],
    emojis: [],
    ...fields,
});

const shown = (versions: readonly StatusEdit[]): (readonly [string | undefined, string])[] =>
    historyRows(versions).map((row) => [row.label, row.version.content]);

Deno.test("a lone version is the one there is now", () => {
    const versions = [version("only")];

    const rows = shown(versions);

    assertEquals(rows, [["Now", "only"]]);
});

Deno.test("two versions are now and the original, newest first", () => {
    const versions = [
        version("first"),
        version("second", { created_at: "2026-03-02T10:00:00.000Z" }),
    ];

    const rows = shown(versions);

    assertEquals(rows, [["Now", "second"], ["Original", "first"]]);
});

Deno.test("versions between the newest and the oldest have no label", () => {
    const versions = [version("first"), version("second"), version("third")];

    const rows = shown(versions);

    assertEquals(rows, [["Now", "third"], [undefined, "second"], ["Original", "first"]]);
});

Deno.test("versions with equal times keep the server's order, reversed", () => {
    const versions = [version("first"), version("second")];

    const rows = shown(versions);

    assertEquals(versions[0]?.created_at, versions[1]?.created_at);
    assertEquals(rows, [["Now", "second"], ["Original", "first"]]);
});

Deno.test("each row keeps its whole version, with a poll or without, and empty content", () => {
    const polled = version("", { poll: { options: [{ title: "Tea" }] } });
    const plain = version("");
    const versions = [polled, plain];

    const rows = historyRows(versions);

    assertEquals(rows.map((row) => row.version), [plain, polled]);
    assertEquals(versions, [polled, plain]);
});

Deno.test("no versions make no rows", () => {
    const versions: StatusEdit[] = [];

    const rows = historyRows(versions);

    assertEquals(rows, []);
});

Deno.test("one version of an edited post is only the latest", () => {
    const edited = { edited_at: "2026-03-02T10:00:00.000Z" };
    const unedited = { edited_at: null };
    const one = [version("one")];
    const two = [version("first"), version("second")];

    const results = [
        onlyLatest(edited, one),
        onlyLatest(edited, two),
        onlyLatest(unedited, one),
        onlyLatest(edited, []),
    ];

    assertEquals(results, [true, false, false, false]);
});
