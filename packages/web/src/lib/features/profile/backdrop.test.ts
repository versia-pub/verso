import { assertEquals } from "@std/assert";
import { memoryStore } from "../../session/testing.ts";
import { backdropOf, hiddenBackdrops } from "./backdrop.ts";

const url = "https://social.example/background.png";
const on = { hidden: false, shown: true };

Deno.test("an account's background applies when it is not hidden and the profile is shown", () => {
    assertEquals(backdropOf({ background: url }, on), url);
});

Deno.test("no background, or an empty one, gives none", () => {
    assertEquals(backdropOf({ background: null }, on), undefined);
    assertEquals(backdropOf({ background: "" }, on), undefined);
    assertEquals(backdropOf({}, on), undefined);
});

Deno.test("a hidden background, or a profile that isn't shown, gives none", () => {
    assertEquals(backdropOf({ background: url }, { ...on, hidden: true }), undefined);
    assertEquals(backdropOf({ background: url }, { ...on, shown: false }), undefined);
});

Deno.test("hiding backgrounds is saved on the device, and is off until then", () => {
    const store = memoryStore();

    assertEquals(hiddenBackdrops(store).get(), false);

    hiddenBackdrops(store).set(true);
    assertEquals(hiddenBackdrops(store).get(), true);
    assertEquals(store.items.get("verso.hide-backgrounds"), "true");

    hiddenBackdrops(store).set(false);
    assertEquals(hiddenBackdrops(store).get(), false);
});

Deno.test("a stored value that is not a boolean reads as off", () => {
    for (const raw of ["1", '"true"', "null", "{", "", "[true]"]) {
        assertEquals(
            hiddenBackdrops(memoryStore({ "verso.hide-backgrounds": raw })).get(),
            false,
        );
    }
});
