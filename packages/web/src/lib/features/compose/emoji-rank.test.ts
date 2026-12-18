import { assertEquals } from "@std/assert";
import { compare, rank, type Ranked } from "./emoji-rank.ts";

const ranked = (shortcode: string, rank: number, custom = false): Ranked => ({
    shortcode,
    rank,
    custom,
});

Deno.test("a prefix ranks before a word start, a substring and no match", () => {
    assertEquals(rank("smile", "sm"), 0);
    assertEquals(rank("big_smile", "sm"), 1);
    assertEquals(rank("husmile", "sm"), 2);
    assertEquals(rank("grin", "sm"), undefined);
});

Deno.test("the shortcode is matched without regard to case", () => {
    assertEquals(rank("SMILE", "sm"), 0);
    assertEquals(rank("Big_Smile", "sm"), 1);
});

Deno.test("a one-character query ranks like any other", () => {
    assertEquals(rank("smile", "s"), 0);
    assertEquals(rank("big_smile", "s"), 1);
    assertEquals(rank("grins", "s"), 2);
    assertEquals(rank("grin", "s"), undefined);
});

Deno.test("compare orders by rank first", () => {
    assertEquals(compare(ranked("zzzzzz", 0), ranked("a", 1)) < 0, true);
});

Deno.test("compare puts custom emoji before Unicode ones of the same rank", () => {
    assertEquals(compare(ranked("longer_name", 0, true), ranked("a", 0)) < 0, true);
});

Deno.test("compare puts the shorter shortcode first, then A-Z", () => {
    assertEquals(compare(ranked("ab", 0), ranked("abc", 0)) < 0, true);
    assertEquals(compare(ranked("ab", 0), ranked("ac", 0)) < 0, true);
    assertEquals(compare(ranked("ab", 0), ranked("ab", 0)), 0);
});
