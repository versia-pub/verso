import { assertEquals } from "@std/assert";
import { announcementFor, countLabel, levelOf } from "./count-level.ts";

Deno.test("the level is near in the last tenth and over past the limit", () => {
    assertEquals(levelOf(51, 500), "none");
    assertEquals(levelOf(50, 500), "near");
    assertEquals(levelOf(0, 500), "near");
    assertEquals(levelOf(-1, 500), "over");
});

Deno.test("a limit of zero is over once there is anything past it", () => {
    assertEquals(levelOf(0, 0), "near");
    assertEquals(levelOf(-1, 0), "over");
});

Deno.test("a limit below zero counts as zero", () => {
    assertEquals(levelOf(0, -5), "near");
});

Deno.test("a change of level is announced and an unchanged level is not", () => {
    assertEquals(announcementFor("none", "near", 40), "40 characters left");
    assertEquals(announcementFor("near", "over", -3), "3 characters over the limit");
    assertEquals(announcementFor("near", "near", 39), "");
});

Deno.test("going back below the threshold announces nothing", () => {
    assertEquals(announcementFor("over", "none", 100), "");
});

Deno.test("the number shown stops at -999+ past the limit", () => {
    assertEquals(countLabel(42), "42");
    assertEquals(countLabel(-999), "-999");
    assertEquals(countLabel(-1000), "-999+");
});
