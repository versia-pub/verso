import { assertEquals } from "@std/assert";
import type { Status } from "../api/mod.ts";
import { Store } from "../store/store.ts";
import { Live } from "./live.ts";
import { emptyFeed, FakeStream, settle, update } from "./testing.ts";

/** A started `Live` whose home feed gets updates once `open` is called. */
const held = async () => {
    const store = new Store();
    const stream = new FakeStream();
    const gate = Promise.withResolvers<void>();
    const asked: Status[] = [];
    const live = new Live({
        connect: () => Promise.resolve(stream),
        store,
        delay: (status) => {
            asked.push(status);

            return gate.promise;
        },
        onChange: () => {},
    });
    const home = emptyFeed(store);
    live.subscribe({ stream: "user" }, { statuses: home });
    live.start();
    await settle();

    stream.push(update("7", "user"));
    await settle();

    return {
        live,
        store,
        stream,
        home,
        asked,
        open: async (): Promise<void> => {
            gate.resolve();
            await settle();
        },
    };
};

Deno.test("a held update is stored at once and reaches its feed afterwards", async () => {
    const h = await held();

    const before = [h.store.status("7")?.id, [...h.home.incoming]];
    await h.open();

    assertEquals(before, ["7", []]);
    assertEquals(h.home.incoming, ["7"]);
    assertEquals(h.asked.map(({ id }) => id), ["7"]);
    h.live.close();
});

Deno.test("a held update that was shown meanwhile isn't added again", async () => {
    const h = await held();
    h.home.prepend("7");

    await h.open();

    assertEquals([h.home.ids, h.home.incoming], [["7"], []]);
    h.live.close();
});

Deno.test("a held update isn't added once the connection is closed", async () => {
    const h = await held();
    h.live.close();

    await h.open();

    assertEquals(h.home.incoming, []);
});

Deno.test("a held update isn't added once its status is deleted", async () => {
    const h = await held();
    h.stream.push({ event: "delete", stream: ["user"], id: "7" });
    await settle();

    await h.open();

    assertEquals(h.home.incoming, []);
    h.live.close();
});
