import { assertEquals } from "@std/assert";
import { announcementFor, countLabel, fillOf, levelOf, slotOf } from "./count-level.ts";

Deno.test("the fill is the used share of the limit, kept between none and full", () => {
    assertEquals(fillOf(250, 500), 0.5);
    assertEquals(fillOf(600, 500), 0);
    assertEquals(fillOf(-10, 500), 1);
});

Deno.test("a limit of zero or less fills the ring without giving NaN", () => {
    assertEquals(fillOf(0, 0), 1);
    assertEquals(fillOf(-5, -1), 1);
});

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
    assertEquals(slotOf(0, -5), "number");
});

Deno.test("a change of level is announced and an unchanged level is not", () => {
    assertEquals(announcementFor("none", "near", 40), "40 characters left");
    assertEquals(announcementFor("near", "over", -3), "3 characters over the limit");
    assertEquals(announcementFor("near", "near", 39), "");
});

Deno.test("going back below the threshold announces nothing", () => {
    assertEquals(announcementFor("over", "none", 100), "");
});

Deno.test("the number takes the ring's place from the last tenth on", () => {
    assertEquals(slotOf(51, 500), "ring");
    assertEquals(slotOf(50, 500), "number");
    assertEquals(slotOf(-1, 500), "number");
});

Deno.test("the number shown stops at -999+ past the limit", () => {
    assertEquals(countLabel(42), "42");
    assertEquals(countLabel(-999), "-999");
    assertEquals(countLabel(-1000), "-999+");
});
