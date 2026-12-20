import { assertEquals } from "@std/assert";
import { SectionFollow } from "./section-follow.ts";

Deno.test("a page loaded on /settings scrolls nowhere and keeps its address until the viewer scrolls", () => {
    const follow = new SectionFollow();

    assertEquals(follow.navigated(undefined), undefined);
    assertEquals(follow.reported("a"), undefined);

    follow.scrolled();

    assertEquals(follow.reported("a"), "a");
});

Deno.test("a page loaded on a section scrolls to it and ignores the cards that pass until the viewer scrolls", () => {
    const follow = new SectionFollow();

    assertEquals(follow.navigated("b"), "b");
    assertEquals(follow.reported("a"), undefined);

    follow.scrolled();

    assertEquals(follow.reported("a"), "a");
});

Deno.test("the viewer scrolling from one card to the next moves the address without scrolling again", () => {
    const follow = new SectionFollow();
    follow.navigated("a");
    follow.scrolled();

    assertEquals(follow.reported("b"), "b");
    assertEquals(follow.navigated("b"), undefined);
});

Deno.test("a card the address was moved to by scrolling is scrolled to when chosen later, every time", () => {
    const follow = new SectionFollow();
    follow.navigated("a");
    follow.scrolled();
    follow.reported("b");
    follow.navigated("b");

    assertEquals(follow.navigated("a"), "a");
    assertEquals(follow.reported("b"), undefined);
    assertEquals(follow.navigated("b"), "b");
    assertEquals(follow.navigated("a"), "a");
});

Deno.test("a move the page didn't see doesn't stop the next choice of that card from scrolling", () => {
    const follow = new SectionFollow();
    follow.navigated("a");
    follow.scrolled();
    follow.reported("b");

    assertEquals(follow.navigated("a"), "a");
    assertEquals(follow.navigated("b"), "b");
});

Deno.test("a card that is already in the address isn't reported again", () => {
    const follow = new SectionFollow();
    follow.navigated("b");
    follow.scrolled();

    assertEquals(follow.reported("b"), undefined);
});

Deno.test("a card the viewer scrolled to is reported once", () => {
    const follow = new SectionFollow();
    follow.navigated(undefined);
    follow.scrolled();

    assertEquals(follow.reported("a"), "a");
    assertEquals(follow.reported("a"), undefined);
});

Deno.test("choosing a card from the menu stops the cards that pass on the way from moving the address", () => {
    const follow = new SectionFollow();
    follow.navigated("a");
    follow.scrolled();
    follow.navigated("c");

    assertEquals(follow.reported("b"), undefined);
});
