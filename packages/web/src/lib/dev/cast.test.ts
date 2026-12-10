import { assertEquals, assertInstanceOf, assertRejects } from "@std/assert";
import { credentialAccount } from "../api/testing.ts";
import { fakeInstance } from "../session/testing.ts";
import { createCast } from "./cast.ts";

const replies = () => ({
    "GET /api/v1/accounts/verify_credentials": { body: credentialAccount({ acct: "somebody" }) },
    "PATCH /api/v1/accounts/update_credentials": {
        body: credentialAccount({ acct: "somebody", display_name: "Ada Plain" }),
    },
});

Deno.test("a cast member is signed in once, with their profile set, however often it is asked for", async () => {
    const { fetch, seen } = fakeInstance(replies());
    const signedIn: string[] = [];
    const cast = createCast({
        origin: "https://social.example",
        fetch,
        signIn: (username) => {
            signedIn.push(username);

            return Promise.resolve("tok");
        },
    });

    const [first, second] = await Promise.all([cast.member("plain"), cast.member("plain")]);
    const third = await cast.member("plain");

    assertEquals(signedIn, ["seed_ada_01"]);
    assertEquals(first, second);
    assertEquals(first, third);
    assertEquals(first.account.display_name, "Ada Plain");
    assertEquals(seen.filter((request) => request.method === "PATCH").length, 1);
    assertEquals(seen[0].headers.get("authorization"), "Bearer tok");
});

Deno.test("a cast member's avatar is uploaded with their display name", async () => {
    const { fetch } = fakeInstance(replies());
    const forms: FormData[] = [];
    const cast = createCast({
        origin: "https://social.example",
        fetch: (input, init) => {
            if (init?.body instanceof FormData) forms.push(init.body);

            return fetch(input, init);
        },
        signIn: () => Promise.resolve("tok"),
    });

    await cast.member("plain");

    assertEquals(forms.length, 1);
    assertEquals(forms[0].get("display_name"), "Ada Plain");
    assertInstanceOf(forms[0].get("avatar"), Blob);
});

Deno.test("a member without a display name keeps the profile they were made with", async () => {
    const { fetch, seen } = fakeInstance(replies());
    const cast = createCast({
        origin: "https://social.example",
        fetch,
        signIn: () => Promise.resolve("tok"),
    });

    await cast.member("nameless");

    assertEquals(seen.map((request) => request.method), ["GET"]);
});

Deno.test("a sign-in that failed is tried again the next time", async () => {
    const { fetch } = fakeInstance(replies());
    let calls = 0;
    const cast = createCast({
        origin: "https://social.example",
        fetch,
        signIn: () =>
            ++calls === 1 ? Promise.reject(new Error("Dev login is off")) : Promise.resolve("tok"),
    });

    await assertRejects(() => cast.member("nameless"), Error, "Dev login is off");
    const member = await cast.member("nameless");

    assertEquals(calls, 2);
    assertEquals(member.username, "seed_nameless_06");
});

Deno.test("strangers have new usernames that the instance accepts", async () => {
    const { fetch } = fakeInstance(replies());
    const cast = createCast({
        origin: "https://social.example",
        fetch,
        signIn: () => Promise.resolve("tok"),
    });

    const [one, two] = [await cast.stranger(), await cast.stranger()];

    assertEquals(one.username === two.username, false);
    for (const { username } of [one, two]) assertEquals(/^[a-z0-9_]{1,30}$/.test(username), true);
});
