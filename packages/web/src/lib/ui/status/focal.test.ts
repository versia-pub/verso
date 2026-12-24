import { assertEquals } from "@std/assert";
import { metaParts, visibilityLabel } from "./focal.ts";

Deno.test("each visibility reads as the composer words it", () => {
    assertEquals(visibilityLabel("public"), "Public");
    assertEquals(visibilityLabel("unlisted"), "Unlisted");
    assertEquals(visibilityLabel("private"), "Followers only");
    assertEquals(visibilityLabel("direct"), "Mentioned people only");
});

const texts = (...args: Parameters<typeof metaParts>): string[] =>
    metaParts(...args).map((part) => part.text);

Deno.test("the line under a post has its time and audience, and Edited only for an edited post", () => {
    const post = {
        created_at: "2026-06-15T12:00:00.000Z",
        visibility: "unlisted" as const,
        quotes_count: 0,
    };
    const edited_at = "2026-06-15T13:00:00.000Z";

    assertEquals(texts({ ...post, edited_at: null }, (iso) => `at ${iso}`), [
        "at 2026-06-15T12:00:00.000Z",
        "Unlisted",
    ]);
    assertEquals(metaParts({ ...post, edited_at }, () => "then").at(-1), {
        text: "Edited",
        editedAt: edited_at,
    });
});

Deno.test("only the edit's part of the line has the time of an edit", () => {
    const post = {
        created_at: "t",
        visibility: "private" as const,
        edited_at: "x",
        quotes_count: 3,
    };

    const times = metaParts(post, () => "then", "en-US").map((part) => part.editedAt);

    assertEquals(times, [undefined, undefined, undefined, "x"]);
});

Deno.test("the line under a post counts its quotes, in the singular for one and shortened when big", () => {
    const post = {
        created_at: "t",
        visibility: "public" as const,
        edited_at: null,
    };
    const line = (quotes_count: number) => texts({ ...post, quotes_count }, () => "then", "en-US");

    assertEquals(line(1), ["then", "Public", "1 quote"]);
    assertEquals(line(1200), ["then", "Public", "1.2K quotes"]);
    assertEquals(line(0), ["then", "Public"]);
    assertEquals(
        texts({ ...post, edited_at: "x", quotes_count: 2 }, () => "then", "en-US"),
        ["then", "Public", "2 quotes", "Edited"],
    );
    assertEquals(
        texts({ ...post, quotes_count: 1_200_000 }, () => "then", "de").at(-1),
        `${new Intl.NumberFormat("de", { notation: "compact" }).format(1_200_000)} quotes`,
    );
});
