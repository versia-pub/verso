import { assertEquals, assertRejects } from "@std/assert";
import { ApiError, type Client } from "../../api/mod.ts";
import { status } from "../../api/testing.ts";
import { Store } from "../../store/store.ts";
import { loadThread, threadIds } from "./thread.ts";

const apiError = (code: number): ApiError =>
    new ApiError(code, "error", undefined, undefined, undefined, undefined);

const clientOf = (
    get: () => Promise<ReturnType<typeof status>>,
    context: () => Promise<{
        ancestors: ReturnType<typeof status>[];
        descendants: ReturnType<typeof status>[];
    }>,
): Pick<
    Client,
    "statuses"
> => ({ statuses: { get, context } } as unknown as Pick<Client, "statuses">);

Deno.test("a thread keeps the server's order and puts every post in the store", async () => {
    const store = new Store();
    const client = clientOf(
        () => Promise.resolve(status({ id: "2" })),
        () =>
            Promise.resolve({
                ancestors: [status({ id: "1" })],
                descendants: [status({ id: "3" }), status({ id: "4" })],
            }),
    );

    const thread = await loadThread(client, store, "2");

    assertEquals(thread, { ancestors: ["1"], focal: "2", descendants: ["3", "4"] });
    assertEquals(thread && threadIds(thread), ["1", "2", "3", "4"]);
    assertEquals(store.status("4")?.id, "4");
});

Deno.test("a status the viewer can't see gives no thread", async () => {
    const client = clientOf(
        () => Promise.reject(apiError(404)),
        () => Promise.reject(apiError(404)),
    );

    assertEquals(await loadThread(client, new Store(), "9"), undefined);
});

Deno.test("other failures are thrown", async () => {
    const client = clientOf(
        () => Promise.reject(apiError(500)),
        () => Promise.resolve({ ancestors: [], descendants: [] }),
    );

    await assertRejects(() => loadThread(client, new Store(), "9"), ApiError);
});
