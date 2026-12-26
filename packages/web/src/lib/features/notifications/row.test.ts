import { assertEquals } from "@std/assert";
import { notificationGroup } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import { personOf } from "../../ui/person.ts";
import { quoted } from "../../ui/status/plain-text.ts";
import {
    accountCount,
    excerptLabel,
    expandLabel,
    hasMore,
    hiddenCount,
    mergePeople,
    newestShownId,
    newNotificationsLabel,
    othersLabel,
    type Piece,
    sentence,
    stackOf,
} from "./row.ts";
import { summary } from "./summary.ts";

Deno.test("the stack shows at most four accounts", () => {
    assertEquals(stackOf([]), []);
    assertEquals(stackOf(["a"]), ["a"]);
    assertEquals(stackOf(["a", "b", "c"]), ["a", "b", "c"]);
    assertEquals(stackOf(["a", "b", "c", "d", "e", "f"]), ["a", "b", "c", "d"]);
});

Deno.test("the hidden count is what the shown faces leave out, never negative", () => {
    assertEquals(hiddenCount(0, 0), 0);
    assertEquals(hiddenCount(4, 4), 0);
    assertEquals(hiddenCount(49, 4), 45);
    assertEquals(hiddenCount(1, 3), 0);
    assertEquals(hiddenCount(5, 0), 5);
});

Deno.test("the account count is the notifications, or the sample if that is larger", () => {
    const sample = ["a", "b", "c"];

    assertEquals(
        accountCount(
            notificationGroup({ notifications_count: 14, sample_account_ids: [...sample] }),
        ),
        14,
    );
    assertEquals(
        accountCount(
            notificationGroup({ notifications_count: 1, sample_account_ids: [...sample] }),
        ),
        3,
    );
    assertEquals(
        accountCount(notificationGroup({ notifications_count: 0, sample_account_ids: [] })),
        0,
    );
});

Deno.test("labels count the accounts and the others", () => {
    assertEquals(expandLabel(14), "Show all 14 accounts");
    assertEquals(othersLabel(1), "1 other");
    assertEquals(othersLabel(2), "2 others");
    assertEquals(othersLabel(12), "12 others");
    assertEquals(newNotificationsLabel(1), "1 new notification");
    assertEquals(newNotificationsLabel(3), "3 new notifications");
});

Deno.test("more accounts remain while some are unlisted, then while the page has a next", () => {
    assertEquals(hasMore(14, 3, false, false), true);
    assertEquals(hasMore(3, 3, false, false), false);
    assertEquals(hasMore(14, 3, true, false), true);
    assertEquals(hasMore(14, 14, true, true), false);
});

Deno.test("merging people keeps the first of each account, in order", () => {
    const a = personOf("a", { ...account, id: "a" });
    const b = personOf("b", { ...account, id: "b" });
    const c = personOf("c", { ...account, id: "c" });

    assertEquals(mergePeople([a, b], [b, c, a]).map(({ id }) => id), ["a", "b", "c"]);
    assertEquals(mergePeople([], []), []);
});

Deno.test("a sentence with no actors is its action", () => {
    assertEquals(sentence({ actors: [], others: 0, action: "A poll has ended" }), [
        { type: "text", text: "A poll has ended" },
    ]);
});

Deno.test("a sentence names one or two actors and the others", () => {
    const text = (value: string): Piece => ({ type: "text", text: value });
    const actor = (id: string): Piece => ({ type: "actor", id });

    assertEquals(sentence({ actors: ["a"], others: 0, action: "liked your post" }), [
        actor("a"),
        text(" liked your post"),
    ]);
    assertEquals(sentence({ actors: ["a", "b"], others: 0, action: "liked your post" }), [
        actor("a"),
        text(" and "),
        actor("b"),
        text(" liked your post"),
    ]);
    assertEquals(sentence({ actors: ["a"], others: 13, action: "liked your post" }), [
        actor("a"),
        text(" and "),
        { type: "others", text: "13 others" },
        text(" liked your post"),
    ]);
    assertEquals(sentence({ actors: ["a", "b"], others: 1, action: "liked your post" }), [
        actor("a"),
        text(", "),
        actor("b"),
        text(" and "),
        { type: "others", text: "1 other" },
        text(" liked your post"),
    ]);
});

Deno.test("the excerpt is the content warning, else the text, else the media", () => {
    const base = { content: "<p>Hello</p>", spoiler_text: "", media_attachments: [] };
    const image = { id: "m", type: "image" } as never;

    assertEquals(excerptLabel({ ...base, spoiler_text: "Spoilers" }), quoted("Spoilers"));
    assertEquals(excerptLabel(base), quoted("Hello"));
    assertEquals(
        excerptLabel({ ...base, content: "", media_attachments: [image] }),
        quoted("Image"),
    );
    assertEquals(excerptLabel({ ...base, content: "" }), "View post");
});

Deno.test("the excerpt of multi-line Markdown-ish content is one clipped line", () => {
    const content = `<p>**Big** news</p><p>- one<br>- two ${"x".repeat(200)}</p>`;
    const label = excerptLabel({ content, spoiler_text: "", media_attachments: [] });

    assertEquals(label.startsWith("“\u2068**Big** news - one - two x"), true);
    assertEquals(label.endsWith("…\u2069”"), true);
    assertEquals(label.includes("\n"), false);
});

const crowds: readonly {
    sample: readonly string[];
    count: number;
    stack: readonly string[];
    total: number;
    said: string;
}[] = [
    { sample: [], count: 0, stack: [], total: 0, said: "liked your post" },
    { sample: ["a"], count: 1, stack: ["a"], total: 1, said: "@a liked your post" },
    {
        sample: ["a", "b"],
        count: 2,
        stack: ["a", "b"],
        total: 2,
        said: "@a and @b liked your post",
    },
    {
        sample: ["a", "b", "c"],
        count: 3,
        stack: ["a", "b", "c"],
        total: 3,
        said: "@a, @b and 1 other liked your post",
    },
    {
        sample: ["a", "b", "c", "d", "e"],
        count: 14,
        stack: ["a", "b", "c", "d"],
        total: 14,
        said: "@a, @b and 12 others liked your post",
    },
    { sample: ["a"], count: 14, stack: ["a"], total: 14, said: "@a and 13 others liked your post" },
    {
        sample: ["a", "b", "c"],
        count: 1,
        stack: ["a", "b", "c"],
        total: 3,
        said: "@a and @b liked your post",
    },
];

for (const { sample, count, stack, total, said } of crowds) {
    Deno.test(`a group of ${count} with ${sample.length} sampled accounts is drawn from the count`, () => {
        const group = notificationGroup({
            notifications_count: count,
            sample_account_ids: [...sample],
        });

        const text = sentence(summary(group, undefined, "v")).map((piece) =>
            piece.type === "actor" ? `@${piece.id}` : piece.text
        ).join("");

        assertEquals(stackOf(sample), stack);
        assertEquals(accountCount(group), total);
        assertEquals(expandLabel(accountCount(group)), `Show all ${total} accounts`);
        assertEquals(text.trim(), said);
    });
}

Deno.test("the newest shown id is the most recent id of the first group", () => {
    const groups = new Map([["a", { most_recent_notification_id: "9" }]]);

    assertEquals(newestShownId(["a", "b"], (key) => groups.get(key)), "9");
    assertEquals(newestShownId(["a"], (key) => groups.get(key)), "9");
});

Deno.test("there is no newest shown id for an empty list or a group the store lacks", () => {
    assertEquals(newestShownId([], () => ({ most_recent_notification_id: "9" })), undefined);
    assertEquals(newestShownId(["a"], () => undefined), undefined);
    assertEquals(
        newestShownId(
            ["a", "b"],
            (key) => key === "b" ? { most_recent_notification_id: "9" } : undefined,
        ),
        undefined,
    );
});
