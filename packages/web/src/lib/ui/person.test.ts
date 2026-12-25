import { assertEquals } from "@std/assert";
import { account } from "../../../../client-api/testing.ts";
import { personOf } from "./person.ts";

Deno.test("a person is named by display name, then username, then handle, then Someone", () => {
    const partial = { ...account, acct: "bo@far.example" };

    assertEquals(personOf("1", account).name, "Alice");
    assertEquals(personOf("1", { ...account, display_name: "" }).name, "alice");
    assertEquals(personOf("1", undefined, partial).name, "bo@far.example");
    assertEquals(personOf("1", undefined, partial).href, "/@bo@far.example");
    assertEquals(personOf("1", undefined).name, "Someone");
    assertEquals(personOf("1", undefined).href, undefined);
    assertEquals(personOf("1", { ...account, display_name: "Zoë 🏳️‍🌈" }).name, "Zoë 🏳️‍🌈");
});

Deno.test("a remote person links to their profile in the app, not on their own server", () => {
    const remote = { ...account, acct: "bo@far.example", url: "https://far.example/@bo" };

    assertEquals(personOf("1", remote).href, "/@bo@far.example");
});

Deno.test("a person shows the account's still avatar and its emojis", () => {
    const emojis = [{
        shortcode: "wave",
        url: "https://social.example/wave.gif",
        static_url: "https://social.example/wave.png",
        visible_in_picker: true,
        category: null,
    }];

    const person = personOf("1", {
        ...account,
        avatar: "https://social.example/a.gif",
        avatar_static: "https://social.example/a.png",
        emojis,
    });

    assertEquals(person.avatar, "https://social.example/a.png");
    assertEquals(person.emojis, emojis);
});
