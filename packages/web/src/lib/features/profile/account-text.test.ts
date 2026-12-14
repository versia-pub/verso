import { assertEquals } from "@std/assert";
import { account } from "../../../../../client-api/testing.ts";
import {
    formatCount,
    hasOwnHeader,
    joinedText,
    nameOf,
    plainNameOf,
    roleColor,
} from "./account-text.ts";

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

Deno.test("the header the server draws for an account without one is not its own", () => {
    assertEquals(hasOwnHeader(account), false);
    assertEquals(
        hasOwnHeader({ id: "1", header: "https://social.example/files/ab12cd.webp" }),
        true,
    );
    assertEquals(
        hasOwnHeader({ id: "1", header: "https://remote.example/accounts/2/header.png" }),
        true,
    );
    assertEquals(hasOwnHeader({ id: "1", header: "not a url" }), true);
});

Deno.test("counts are in full up to 9,999 and shortened after", () => {
    assertEquals(formatCount(0, "en-US"), "0");
    assertEquals(formatCount(9_999, "en-US"), "9,999");
    assertEquals(formatCount(12_345, "en-US"), "12K");
    assertEquals(formatCount(1_500_000, "en-US"), "1.5M");
    assertEquals(formatCount(1_234, "de-DE"), "1.234");
});

Deno.test("the count switches to shortened from exactly 10,000", () => {
    assertEquals(formatCount(9_999, "en"), "9,999");
    assertEquals(formatCount(10_000, "en"), "10K");
});

Deno.test("the join date is the month and year in UTC, whatever the viewer's zone", () => {
    assertEquals(joinedText("2026-05-01T00:00:00.000Z", "en-GB"), "May 2026");
    assertEquals(joinedText("2025-12-31T23:59:59.000Z", "en-US"), "December 2025");
});

Deno.test("a role's colour is used only if it is hex", () => {
    assertEquals(roleColor("#ff3838"), "#ff3838");
    assertEquals(roleColor("#FFF"), "#FFF");
    assertEquals(roleColor(""), undefined);
    assertEquals(roleColor("red"), undefined);
    assertEquals(roleColor("#ff3838; background: url(x)"), undefined);
    assertEquals(roleColor("#12345"), undefined);
});

Deno.test("a role's colour may have an alpha channel, but a seven-digit hex is not a colour", () => {
    assertEquals(roleColor("#11223344"), "#11223344");
    assertEquals(roleColor("#1122334"), undefined);
});
