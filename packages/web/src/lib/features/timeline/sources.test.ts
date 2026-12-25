import { assertEquals } from "@std/assert";
import { createClient } from "../../api/mod.ts";
import { status } from "../../api/testing.ts";
import { feedName, loader, subscription, type TimelineKind } from "./sources.ts";

const kinds: readonly TimelineKind[] = [
    { kind: "home" },
    { kind: "local" },
    { kind: "federated" },
    { kind: "tag", tag: "Cats" },
    { kind: "list", id: "5" },
];

/** A client whose requests are recorded, and answered with one status. */
const recording = () => {
    const urls: string[] = [];
    const client = createClient("https://social.example", {
        fetch: (input) => {
            urls.push(String(input));

            return Promise.resolve(Response.json([status({ id: "7" })]));
        },
    });

    return { client, urls };
};

Deno.test("each timeline has its own feed name, and a tag's is lowercase", () => {
    assertEquals(kinds.map(feedName), ["home", "local", "federated", "tag:cats", "list:5"]);
});

Deno.test("each timeline loads from its own endpoint and gives its statuses", async () => {
    const { client, urls } = recording();
    const loaded = [];

    for (const timeline of kinds) {
        loaded.push((await loader(timeline, client)({ max_id: "9" })).map(({ id }) => id));
    }

    assertEquals(loaded, [["7"], ["7"], ["7"], ["7"], ["7"]]);
    assertEquals(urls, [
        "https://social.example/api/v1/timelines/home?max_id=9",
        "https://social.example/api/v1/timelines/public?max_id=9&local=true",
        "https://social.example/api/v1/timelines/public?max_id=9",
        "https://social.example/api/v1/timelines/tag/Cats?max_id=9",
        "https://social.example/api/v1/timelines/list/5?max_id=9",
    ]);
});

Deno.test("a tag is asked for as written, escaped", async () => {
    const { client, urls } = recording();

    await loader({ kind: "tag", tag: "Café/#1" }, client)({});

    assertEquals(urls, ["https://social.example/api/v1/timelines/tag/Caf%C3%A9%2F%231"]);
});

Deno.test("each timeline but home subscribes to a stream of its own", () => {
    assertEquals(kinds.map(subscription), [
        undefined,
        { stream: "public:local" },
        { stream: "public" },
        { stream: "hashtag", tag: "cats" },
        { stream: "list", list: "5" },
    ]);
});
