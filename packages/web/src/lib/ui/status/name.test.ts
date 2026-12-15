import { assertEquals } from "@std/assert";
import { nameOf, plainNameOf } from "./name.ts";

const blob = {
    shortcode: "blob",
    url: "https://social.example/blob.png",
    static_url: "https://social.example/blob.png",
    visible_in_picker: true,
    category: null,
};

Deno.test("the name is the display name, or the username when it is blank", () => {
    assertEquals(nameOf({ display_name: "Alice", username: "alice" }), "Alice");
    assertEquals(nameOf({ display_name: " \n", username: "alice" }), "alice");
    assertEquals(nameOf({ display_name: "", username: "alice" }), "alice");
});

Deno.test("the plain name drops custom emojis and keeps other emoji and scripts", () => {
    const named = (display_name: string) => ({ display_name, username: "alice", emojis: [blob] });

    assertEquals(plainNameOf(named("Alice :blob:")), "Alice");
    assertEquals(plainNameOf(named("Alice :other:")), "Alice :other:");
    assertEquals(plainNameOf(named("👩‍👩‍👧 Family")), "👩‍👩‍👧 Family");
    assertEquals(plainNameOf(named("علي")), "علي");
    assertEquals(plainNameOf(named("Two\nlines")), "Two lines");
    assertEquals(plainNameOf(named(":blob:")), "alice");
});
