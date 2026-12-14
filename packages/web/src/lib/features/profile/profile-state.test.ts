import { assertEquals } from "@std/assert";
import { account } from "../../../../../client-api/testing.ts";
import { movedTo, profileState } from "./profile-state.ts";

const viewer = { own: false, following: false, revealed: false };

Deno.test("an account with no flags shows in full", () => {
    assertEquals(profileState(account, viewer), "shown");
    assertEquals(profileState(account, { own: true, following: true, revealed: true }), "shown");
});

Deno.test("a suspended account is suspended whatever the viewer's relation to it", () => {
    const suspended = { ...account, suspended: true as const };

    assertEquals(profileState(suspended, viewer), "suspended");
    assertEquals(
        profileState(suspended, { own: true, following: true, revealed: true }),
        "suspended",
    );
});

Deno.test("a limited account is hidden from a viewer who doesn't follow it", () => {
    assertEquals(profileState({ ...account, limited: true }, viewer), "limited");
});

Deno.test("a limited account shows to its owner, to a follower and once revealed", () => {
    const limited = { ...account, limited: true as const };

    assertEquals(profileState(limited, { ...viewer, own: true }), "shown");
    assertEquals(profileState(limited, { ...viewer, following: true }), "shown");
    assertEquals(profileState(limited, { ...viewer, revealed: true }), "shown");
});

Deno.test("a suspended and limited account is suspended", () => {
    const both = { ...account, suspended: true as const, limited: true as const };

    assertEquals(profileState(both, viewer), "suspended");
});

Deno.test("an account that moved gives the account it moved to", () => {
    const target = { ...account, id: "2", acct: "bob" };

    assertEquals(movedTo({ ...account, moved: target }), target);
});

Deno.test("an account that didn't move has no account it moved to", () => {
    assertEquals(movedTo(account), undefined);
    assertEquals(movedTo({ ...account, moved: null }), undefined);
});

Deno.test("a suspended account that moved has no account it moved to", () => {
    const suspended = { ...account, suspended: true as const, moved: { ...account, id: "2" } };

    assertEquals(movedTo(suspended), undefined);
});
