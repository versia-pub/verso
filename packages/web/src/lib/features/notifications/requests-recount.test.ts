import { assertEquals } from "@std/assert";
import { Store } from "../../store/store.ts";
import { importRunes } from "../../testing/runes.ts";

const { FollowRequests } = await importRunes<typeof import("./requests.ts")>(
    import.meta.resolve("./requests.ts"),
);

Deno.test("a recount reports a change only when the count differs", () => {
    let changes = 0;
    const requests = new FollowRequests({
        list: () => Promise.reject(new Error("unused")),
        authorize: () => Promise.resolve(),
        reject: () => Promise.resolve(),
        store: new Store(),
        count: 2,
        onChange: () => changes++,
    });

    requests.recount(2);
    const same = changes;
    requests.recount(5);

    assertEquals([same, changes, requests.count], [0, 1, 5]);
});
