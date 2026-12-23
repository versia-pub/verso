import { assertEquals } from "@std/assert";
import type { NotificationType } from "../../api/mod.ts";
import { groupResults, notificationGroup, status } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import { wholeStatusesOf } from "../../store/groups.ts";
import {
    accountCount,
    clip,
    excerptLabel,
    expandLabel,
    hasMore,
    hiddenCount,
    type IconKey,
    mergePeople,
    newestShownId,
    newNotificationsLabel,
    othersLabel,
    personOf,
    type Piece,
    rowKind,
    sentence,
    stackOf,
    statusExtra,
    typeIcon,
} from "./row.ts";
import { summary } from "./summary.ts";

const types: readonly NotificationType[] = [
    "mention",
    "status",
    "reblog",
    "follow",
    "follow_request",
    "favourite",
    "poll",
    "update",
    "admin.sign_up",
    "admin.report",
    "severed_relationships",
    "moderation_warning",
    "quote",
    "quoted_update",
    "reaction",
];

Deno.test("a status, mention or quote is a status row and a follow request a request row", () => {
    assertEquals(
        (["mention", "quote", "status", "follow_request"] as const).map(rowKind),
        ["status", "status", "status", "request"],
    );
});

Deno.test("the types with a status row are those whose status the store takes as a whole post", () => {
    const whole = types.filter((type) =>
        wholeStatusesOf(groupResults({
            statuses: [status({ id: "1" })],
            notification_groups: [notificationGroup({ type, status_id: "1" })],
        })).length > 0
    );

    assertEquals(whole, types.filter((type) => rowKind(type) === "status"));
});

Deno.test("every other type is a summary row", () => {
    const others = types.filter((type) =>
        !["mention", "quote", "status", "follow_request"].includes(type)
    );

    assertEquals(others.map(rowKind), others.map(() => "summary"));
});

Deno.test("each notification type has an icon", () => {
    const icons: Record<NotificationType, IconKey> = {
        favourite: "heart",
        reblog: "repeat",
        reaction: "smile-plus",
        follow: "user-plus",
        "admin.sign_up": "user-plus",
        follow_request: "user-plus",
        poll: "chart-bar",
        update: "pencil",
        quoted_update: "pencil",
        "admin.report": "flag",
        severed_relationships: "unlink",
        moderation_warning: "shield-alert",
        mention: "at-sign",
        quote: "quote",
        status: "bell",
    };

    for (const type of types) assertEquals(typeIcon(type), icons[type], type);
});

Deno.test("a mention that replies to the viewer has a reply icon, other types ignore it", () => {
    assertEquals(typeIcon("mention", true), "reply");
    assertEquals(typeIcon("mention", false), "at-sign");
    assertEquals(typeIcon("quote", true), "quote");
    assertEquals(typeIcon("favourite", true), "heart");
});

Deno.test("a status notes its media, else its poll, else nothing", () => {
    const media = [{ type: "image" }] as never;
    const poll = {} as never;

    assertEquals(statusExtra({ media_attachments: media, poll: null }), "Image");
    assertEquals(statusExtra({ media_attachments: [], poll }), "Poll");
    assertEquals(statusExtra({ media_attachments: media, poll }), "Image");
    assertEquals(statusExtra({ media_attachments: [], poll: null }), undefined);
});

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

Deno.test("a person is named by display name, then username, then handle, then Someone", () => {
    const partial = { ...account, acct: "bo@far.example" };

    assertEquals(personOf("1", account).name, "Alice");
    assertEquals(personOf("1", { ...account, display_name: "" }).name, "alice");
    assertEquals(personOf("1", undefined, partial).name, "bo@far.example");
    assertEquals(personOf("1", undefined, partial).url, account.url);
    assertEquals(personOf("1", undefined).name, "Someone");
    assertEquals(personOf("1", undefined).url, undefined);
    assertEquals(personOf("1", { ...account, display_name: "Zoë 🏳️‍🌈" }).name, "Zoë 🏳️‍🌈");
});

Deno.test("a person shows the account's still avatar and its emojis", () => {
    const emojis = [{
        shortcode: "wave",
        url: "https://social.example/wave.gif",
        static_url: "https://social.example/wave.png",
        visible_in_picker: true,
        category: null,
    }];

    const person = personOf("1", {
        ...account,
        avatar: "https://social.example/a.gif",
        avatar_static: "https://social.example/a.png",
        emojis,
    });

    assertEquals(person.avatar, "https://social.example/a.png");
    assertEquals(person.emojis, emojis);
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

Deno.test("clip leaves short text and cuts long text without splitting an emoji", () => {
    const flag = "🏳️‍🌈";

    assertEquals(clip("short", 10), "short");
    assertEquals(clip("abc", 3), "abc");
    assertEquals(clip("abcdef", 3), "abc…");
    assertEquals(clip(`${flag}${flag}${flag}`, 2), `${flag}${flag}…`);
    assertEquals(clip("ab \ncd", 3), "ab…");
    assertEquals(clip("", 3), "");
});

Deno.test("the excerpt is the content warning, else the text, else the media", () => {
    const base = { content: "<p>Hello</p>", spoiler_text: "", media_attachments: [] };
    const image = { id: "m", type: "image" } as never;

    assertEquals(excerptLabel({ ...base, spoiler_text: "Spoilers" }), "“Spoilers”");
    assertEquals(excerptLabel(base), "“Hello”");
    assertEquals(excerptLabel({ ...base, content: "", media_attachments: [image] }), "“Image”");
    assertEquals(excerptLabel({ ...base, content: "" }), "View post");
});

Deno.test("the excerpt keeps 90 characters and clips the 91st", () => {
    const of = (length: number): string =>
        excerptLabel({ content: "x".repeat(length), spoiler_text: "", media_attachments: [] });

    assertEquals(of(90), `“${"x".repeat(90)}”`);
    assertEquals(of(91), `“${"x".repeat(90)}…”`);
});

Deno.test("the excerpt of multi-line Markdown-ish content is one clipped line", () => {
    const content = `<p>**Big** news</p><p>- one<br>- two ${"x".repeat(200)}</p>`;
    const label = excerptLabel({ content, spoiler_text: "", media_attachments: [] });

    assertEquals(label.startsWith("“**Big** news - one - two x"), true);
    assertEquals(label.endsWith("…”"), true);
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
