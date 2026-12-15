import { assertEquals } from "@std/assert";
import { metaParts, visibilityLabel } from "./focal.ts";

Deno.test("each visibility reads as the composer words it", () => {
    assertEquals(visibilityLabel("public"), "Public");
    assertEquals(visibilityLabel("unlisted"), "Unlisted");
    assertEquals(visibilityLabel("private"), "Followers only");
    assertEquals(visibilityLabel("direct"), "Mentioned people only");
});

Deno.test("the line under a post has its time and audience, and Edited only for an edited post", () => {
    const post = {
        created_at: "2026-06-15T12:00:00.000Z",
        visibility: "unlisted" as const,
        quotes_count: 0,
    };

    assertEquals(metaParts({ ...post, edited_at: null }, (iso) => `at ${iso}`), [
        "at 2026-06-15T12:00:00.000Z",
        "Unlisted",
    ]);
    assertEquals(
        metaParts({ ...post, edited_at: "2026-06-15T13:00:00.000Z" }, () => "then").at(-1),
        "Edited",
    );
});

Deno.test("the line under a post counts its quotes, in the singular for one and shortened when big", () => {
    const post = {
        created_at: "t",
        visibility: "public" as const,
        edited_at: null,
    };
    const line = (quotes_count: number | undefined) =>
        metaParts({ ...post, quotes_count }, () => "then", "en-US");

    assertEquals(line(1), ["then", "Public", "1 quote"]);
    assertEquals(line(1200), ["then", "Public", "1.2K quotes"]);
    assertEquals(line(0), ["then", "Public"]);
    assertEquals(line(undefined), ["then", "Public"]);
    assertEquals(
        metaParts({ ...post, edited_at: "x", quotes_count: 2 }, () => "then", "en-US"),
        ["then", "Public", "2 quotes", "Edited"],
    );
    assertEquals(
        metaParts({ ...post, quotes_count: 1_200_000 }, () => "then", "de").at(-1),
        `${new Intl.NumberFormat("de", { notation: "compact" }).format(1_200_000)} quotes`,
    );
});
