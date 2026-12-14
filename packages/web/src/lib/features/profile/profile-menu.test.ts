import { assertEquals } from "@std/assert";
import { relationship } from "../../api/testing.ts";
import { MUTE_DURATIONS, profileMenu } from "./profile-menu.ts";

const menu = (fields: Parameters<typeof relationship>[0]) =>
    profileMenu(relationship(fields), "@bob");

Deno.test("with no relationship the items ask before they mute or block", () => {
    const { mute, block } = menu({});

    assertEquals([mute.action, mute.label], ["mute", "Mute @bob…"]);
    assertEquals([block.action, block.label], ["block", "Block @bob…"]);
});

Deno.test("a muted account is unmuted at once, and the block item stays as it was", () => {
    const { mute, block } = menu({ muting: true });

    assertEquals([mute.action, mute.label], ["unmute", "Unmute @bob"]);
    assertEquals(block.action, "block");
});

Deno.test("a blocked account is unblocked at once, and the mute item stays as it was", () => {
    const { mute, block } = menu({ blocking: true });

    assertEquals([block.action, block.label], ["unblock", "Unblock @bob"]);
    assertEquals(mute.action, "mute");
});

Deno.test("every label names the account it is for", () => {
    const { mute, block } = profileMenu(relationship({ muting: true }), "@ann");

    assertEquals([mute.label, block.label], ["Unmute @ann", "Block @ann…"]);
});

Deno.test("each error names the account and what could not be done", () => {
    const states = [{}, { muting: true }, { blocking: true }];
    const errors = states.flatMap((fields) => {
        const { mute, block } = menu(fields);

        return [mute.error, block.error];
    });

    assertEquals(errors, [
        "Couldn't mute @bob. Try again.",
        "Couldn't block @bob. Try again.",
        "Couldn't unmute @bob. Try again.",
        "Couldn't block @bob. Try again.",
        "Couldn't mute @bob. Try again.",
        "Couldn't unblock @bob. Try again.",
    ]);
});

Deno.test("a mute lasts until it is undone, or one of a few lengths", () => {
    assertEquals(MUTE_DURATIONS.map(({ seconds }) => seconds), [0, 3600, 86400, 604800]);
    assertEquals(MUTE_DURATIONS[0].label, "Forever");
});
