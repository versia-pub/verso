import { assertEquals } from "@std/assert";
import { metaParts, stats, visibilityLabel } from "./focal.ts";

Deno.test("each visibility reads as the composer words it", () => {
    assertEquals(visibilityLabel("public"), "Public");
    assertEquals(visibilityLabel("unlisted"), "Unlisted");
    assertEquals(visibilityLabel("private"), "Followers only");
    assertEquals(visibilityLabel("direct"), "Mentioned people only");
});

Deno.test("the line under a post has its time and audience, and Edited only for an edited post", () => {
    const post = { created_at: "2026-06-15T12:00:00.000Z", visibility: "unlisted" as const };

    assertEquals(metaParts({ ...post, edited_at: null }, (iso) => `at ${iso}`), [
        "at 2026-06-15T12:00:00.000Z",
        "Unlisted",
    ]);
    assertEquals(
        metaParts({ ...post, edited_at: "2026-06-15T13:00:00.000Z" }, () => "then").at(-1),
        "Edited",
    );
});

Deno.test("the counts name one in the singular, shorten big ones and leave out nothing", () => {
    assertEquals(
        stats(
            { replies_count: 1, reblogs_count: 1, favourites_count: 1200, quotes_count: 0 },
            "en-US",
        ),
        [
            { count: "1", label: "reply" },
            { count: "1", label: "boost" },
            { count: "1.2K", label: "likes" },
        ],
    );
    assertEquals(
        stats({ replies_count: 0, reblogs_count: 0, favourites_count: 0, quotes_count: undefined }),
        [],
    );
    assertEquals(
        stats(
            { replies_count: 3, reblogs_count: 0, favourites_count: 0, quotes_count: 3 },
            "en-US",
        ),
        [{ count: "3", label: "replies" }, { count: "3", label: "quotes" }],
    );
});
