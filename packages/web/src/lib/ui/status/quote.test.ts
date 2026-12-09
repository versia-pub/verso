import { assertEquals } from "@std/assert";
import type { Status } from "../../api/mod.ts";
import { mediaAttachment, status } from "../../api/testing.ts";
import { quotedStatus, quoteMedia } from "./quote.ts";

Deno.test("the quoted status is the one a full quote holds", () => {
    const quoted = status({ id: "9" });

    assertEquals(quotedStatus({ state: "accepted", quoted_status: quoted }), quoted);
});

Deno.test("a missing, shallow or empty quote has no quoted status", () => {
    assertEquals(quotedStatus(null), null);
    assertEquals(quotedStatus(undefined), null);
    assertEquals(quotedStatus({ state: "accepted", quoted_status_id: "9" }), null);
    assertEquals(quotedStatus({ state: "deleted", quoted_status: null }), null);
});

const withMedia = (count: number, fields: Partial<Status> = {}): Status =>
    status({
        media_attachments: Array.from({ length: count }, (_, i) =>
            mediaAttachment({ id: String(i), preview_url: `https://example.com/${i}.png` })),
        ...fields,
    });

Deno.test("a status with no media shows none", () => {
    assertEquals(quoteMedia(status()), { kind: "none" });
});

Deno.test("media without a preview shows none", () => {
    const quoted = status({ media_attachments: [mediaAttachment({ preview_url: null })] });

    assertEquals(quoteMedia(quoted), { kind: "none" });
});

Deno.test("media shows as thumbnails, four at most", () => {
    const result = quoteMedia(withMedia(6));

    assertEquals(result.kind === "thumbs" && result.items.map(({ id }) => id), [
        "0",
        "1",
        "2",
        "3",
    ]);
});

Deno.test("media without a preview doesn't count towards the four", () => {
    const quoted = withMedia(5);
    quoted.media_attachments[0] = mediaAttachment({ id: "none", preview_url: null });

    const result = quoteMedia(quoted);

    assertEquals(result.kind === "thumbs" && result.items.map(({ id }) => id), [
        "1",
        "2",
        "3",
        "4",
    ]);
});

Deno.test("sensitive media is covered by a label", () => {
    assertEquals(quoteMedia(withMedia(2, { sensitive: true })), { kind: "hidden" });
});

Deno.test("a sensitive status with nothing to show has no label", () => {
    assertEquals(quoteMedia(withMedia(0, { sensitive: true })), { kind: "none" });
});

Deno.test("a content warning hides the media and the label", () => {
    assertEquals(
        quoteMedia(withMedia(2, { sensitive: true, spoiler_text: "Spoilers" })),
        { kind: "none" },
    );
});
