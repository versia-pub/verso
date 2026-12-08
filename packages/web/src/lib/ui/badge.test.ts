import { assertEquals } from "@std/assert";
import { badgeText } from "./badge.ts";

Deno.test("the badge shows the count up to 99, and 99+ above", () => {
    assertEquals(badgeText(1), "1");
    assertEquals(badgeText(99), "99");
    assertEquals(badgeText(100), "99+");
});
