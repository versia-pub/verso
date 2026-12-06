import { assertEquals, assertThrows } from "@std/assert";
import { addAccount, currentAccount, listAccounts, removeAccount, switchTo } from "./accounts.ts";
import { memoryStore, testContext } from "./testing.ts";

const alice = { id: "1", acct: "alice", token: "token-a" };
const bob = { id: "2", acct: "bob", token: "token-b" };

Deno.test("an added account becomes the current one", () => {
    const context = testContext();

    addAccount(context, alice);
    addAccount(context, bob);

    assertEquals(listAccounts(context), [alice, bob]);
    assertEquals(currentAccount(context), bob);
});

Deno.test("adding an account that is stored replaces it, to take its new token", () => {
    const context = testContext();
    addAccount(context, alice);
    addAccount(context, bob);

    addAccount(context, { ...alice, token: "newer" });

    assertEquals(listAccounts(context), [bob, { ...alice, token: "newer" }]);
    assertEquals(currentAccount(context)?.token, "newer");
});

Deno.test("switching changes the current account, and refuses an unknown one", () => {
    const context = testContext();
    addAccount(context, alice);
    addAccount(context, bob);

    switchTo(context, "1");

    assertEquals(currentAccount(context), alice);
    assertThrows(() => switchTo(context, "3"), Error, "no signed-in account 3");
    assertEquals(currentAccount(context), alice);
});

Deno.test("removing the current account makes the first one left current", () => {
    const context = testContext();
    addAccount(context, alice);
    addAccount(context, bob);

    removeAccount(context, "2");
    assertEquals(currentAccount(context), alice);

    removeAccount(context, "1");
    assertEquals(currentAccount(context), undefined);
    assertEquals(listAccounts(context), []);
});

Deno.test("removing another account keeps the current one", () => {
    const context = testContext();
    const carol = { id: "3", acct: "carol", token: "token-c" };
    addAccount(context, alice);
    addAccount(context, bob);
    addAccount(context, carol);

    removeAccount(context, "1");

    assertEquals(currentAccount(context), carol);
});

Deno.test("unreadable or wrong-shaped storage counts as no accounts and is overwritten", () => {
    for (const stored of ["{", "[]", '{"version":2,"current":null,"accounts":[]}']) {
        const context = { ...testContext(), accounts: memoryStore({ "verso.accounts": stored }) };
        assertEquals(listAccounts(context), []);

        addAccount(context, alice);

        assertEquals(listAccounts(context), [alice]);
    }
});

Deno.test("a current account that isn't stored counts as none", () => {
    const stored = JSON.stringify({ version: 1, current: "9", accounts: [alice] });
    const context = { ...testContext(), accounts: memoryStore({ "verso.accounts": stored }) };

    assertEquals(currentAccount(context), undefined);
    assertEquals(listAccounts(context), [alice]);
});
