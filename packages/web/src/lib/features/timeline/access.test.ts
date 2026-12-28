import { assertEquals } from "@std/assert";
import { type ReadApp, readState } from "./access.ts";

const instance = (anonymous: string[]) => ({ configuration: { permissions: { anonymous } } });

const app = (over: Partial<ReadApp>): ReadApp => ({
    session: { loading: false, signedIn: false },
    instance: instance([]),
    client: undefined,
    failed: false,
    ...over,
});

const signedIn = { loading: false, signedIn: true };

Deno.test("waits while the session loads, even with an error", () => {
    const session = { loading: true, signedIn: true };

    assertEquals(readState(app({ session, client: {}, failed: true })), "loading");
});

Deno.test("a signed-in account is ready once it has a client", () => {
    assertEquals(readState(app({ session: signedIn, client: {} })), "ready");
});

Deno.test("a signed-in account waits for its client, and fails if there is an error", () => {
    assertEquals(readState(app({ session: signedIn })), "loading");
    assertEquals(readState(app({ session: signedIn, failed: true })), "failed");
});

Deno.test("a signed-out visitor waits for the instance, and fails if there is an error", () => {
    assertEquals(readState(app({ instance: undefined })), "loading");
    assertEquals(readState(app({ instance: undefined, failed: true })), "failed");
});

Deno.test("a signed-out visitor is ready when the instance lets anyone read, else logs in", () => {
    assertEquals(readState(app({ instance: instance(["read:note"]) })), "ready");
    assertEquals(readState(app({ instance: instance(["read:account"]) })), "login");
});
