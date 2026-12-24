import { assertEquals } from "@std/assert";
import type { Status } from "../../api/mod.ts";
import { credentialAccount, relationship, status } from "../../api/testing.ts";
import { type MenuViewer, type StatusMenu, statusMenu } from "./status-menu.ts";

const ORIGIN = "https://social.example";
const author = status().account;
const reporter = credentialAccount({ permissions: ["owner:report"] });
const visitor: MenuViewer = { id: undefined, account: undefined };
const other: MenuViewer = { id: "9", account: reporter };
const own: MenuViewer = { id: author.id, account: reporter };
const REMOTE = "https://other.example/@ann/1";

const labels = (menu: StatusMenu): string[][] =>
    menu.groups.map((group) =>
        group.map(({ label, disabled }) => disabled ? `${label} (off)` : label)
    );

Deno.test("a visitor can only copy", () => {
    const menu = statusMenu(status({ pinned: false }), visitor, undefined, ORIGIN);

    assertEquals(labels(menu), [["Copy link", "Copy text", "Copy API response"]]);
});

Deno.test("an own post can be edited, copied, muted, pinned, redrafted and deleted", () => {
    const menu = statusMenu(status({ pinned: false, muted: false }), own, undefined, ORIGIN);

    assertEquals(labels(menu), [
        ["Edit"],
        ["Copy link", "Copy text", "Copy API response"],
        ["Mute conversation", "Pin to profile"],
        ["Delete and redraft…", "Delete…"],
    ]);
    assertEquals(menu.groups.at(-1)?.map(({ asks, danger }) => [asks, danger]), [
        [true, true],
        [true, true],
    ]);
});

Deno.test("an own boost of an own post edits, redrafts and deletes the post it shows", () => {
    const boost = status({ id: "12", reblog: status({ id: "11" }) });

    const menu = statusMenu(boost, own, undefined, ORIGIN);

    assertEquals(menu.post.id, "11");
    assertEquals(labels(menu)[0], ["Edit"]);
    assertEquals(labels(menu).at(-1), ["Delete and redraft…", "Delete…"]);
});

Deno.test("an own boost of someone else's post can't edit, redraft or delete it", () => {
    const theirs = status({ id: "11", account: { ...author, id: "9" } });
    const boost = status({ id: "12", reblog: theirs });

    const ids = statusMenu(boost, own, relationship(), ORIGIN).groups.flat().map(({ id }) => id);

    assertEquals(ids.filter((id) => ["edit", "redraft", "delete"].includes(id)), []);
});

Deno.test("an own post that can't be pinned has no pin item, and a pinned one unpins", () => {
    const direct = statusMenu(status(), own, undefined, ORIGIN);
    const pinned = statusMenu(status({ pinned: true, muted: true }), own, undefined, ORIGIN);

    assertEquals(labels(direct)[2], ["Mute conversation"]);
    assertEquals(labels(pinned)[2], ["Unmute conversation", "Unpin from profile"]);
});

Deno.test("someone else's local post offers to follow, list, mute, block and report", () => {
    const menu = statusMenu(status(), other, relationship(), ORIGIN);

    assertEquals(labels(menu), [
        ["Follow", "Add to list… (off)"],
        ["Copy link", "Copy text", "Copy API response"],
        ["Mute conversation"],
        ["Mute…", "Block…", "Report post…"],
    ]);
    assertEquals(menu.others?.lists.hint, "Follow to add to lists");
});

Deno.test("a remote post can also be copied and opened where it came from", () => {
    const menu = statusMenu(status({ url: REMOTE }), visitor, undefined, ORIGIN);

    assertEquals(labels(menu), [
        ["Copy link", "Copy original link", "Open original", "Copy text", "Copy API response"],
    ]);
    assertEquals([menu.link, menu.originalLink], [`${ORIGIN}/@alice/10`, REMOTE]);
    assertEquals(menu.groups[0]?.find(({ id }) => id === "original")?.href, REMOTE);
});

Deno.test("a remote post with no url has its uri to copy and no page to open", () => {
    const uri = "https://other.example/notes/1";

    // Mastodon's API allows a null url, which this type doesn't.
    const post = status({ url: null as unknown as string, uri });

    const menu = statusMenu(post, visitor, undefined, ORIGIN);

    assertEquals(menu.originalLink, uri);
    assertEquals(menu.groups[0]?.some(({ id }) => id === "original"), false);
});

Deno.test("while the relationship is fetched, what depends on it is off and unexplained", () => {
    const menu = statusMenu(status(), other, undefined, ORIGIN);

    assertEquals(labels(menu)[0], ["Follow (off)", "Add to list… (off)"]);
    assertEquals(menu.others?.lists.hint, undefined);
    assertEquals(labels(menu)[3], ["Mute… (off)", "Block… (off)", "Report post…"]);
});

Deno.test("if the relationship couldn't be fetched, mute and block are offered", () => {
    const menu = statusMenu(status(), other, undefined, ORIGIN, true);

    assertEquals(labels(menu)[0], ["Follow (off)", "Add to list… (off)"]);
    assertEquals(labels(menu)[3], ["Mute…", "Block…", "Report post…"]);
});

Deno.test("the follow item says which way it goes", () => {
    const first = (changes: Parameters<typeof relationship>[0]) =>
        labels(statusMenu(status(), other, relationship(changes), ORIGIN))[0];

    assertEquals(first({ following: true }), ["Unfollow", "Add to list…"]);
    assertEquals(first({ requested: true }), ["Cancel request", "Add to list…"]);
    assertEquals(first({ followed_by: true }), ["Follow back", "Add to list… (off)"]);
    assertEquals(first({ blocking: true }), ["Follow (off)", "Add to list… (off)"]);
});

Deno.test("a suspended author can't be followed", () => {
    const post = status({ account: { ...author, suspended: true } });

    const menu = statusMenu(post, other, relationship(), ORIGIN);

    assertEquals(labels(menu)[0], ["Add to list… (off)"]);
});

Deno.test("a muted or blocked author can be unmuted or unblocked", () => {
    const last = (changes: Parameters<typeof relationship>[0]) =>
        labels(statusMenu(status(), other, relationship(changes), ORIGIN)).at(-1);

    assertEquals(last({ muting: true }), ["Unmute", "Block…", "Report post…"]);
    assertEquals(last({ blocking: true }), ["Mute…", "Unblock", "Report post…"]);
});

Deno.test("without the permission to report there is no report item", () => {
    const viewer = { id: "9", account: credentialAccount() };

    const menu = statusMenu(status(), viewer, undefined, ORIGIN);

    assertEquals(labels(menu).at(-1), ["Mute… (off)", "Block… (off)"]);
});

Deno.test("the text to copy starts with the content warning, and is left out when empty", () => {
    const text = (changes: Partial<Status>) =>
        statusMenu(status(changes), visitor, undefined, ORIGIN);
    const empty = text({ content: "", spoiler_text: "" });

    assertEquals(text({ content: "<p>a</p><p>b</p>", spoiler_text: "cw" }).text, "cw\n\na\n\nb");
    assertEquals(text({ content: "", spoiler_text: "cw" }).text, "cw");
    assertEquals(labels(empty), [["Copy link", "Copy API response"]]);
});

Deno.test("the menu of a boost acts on the boosted post", () => {
    const boosted = status({ id: "11" });
    const boost = status({ id: "12", account: { ...author, id: "9" }, reblog: boosted });

    const menu = statusMenu(boost, other, relationship(), ORIGIN);

    assertEquals([menu.post.id, menu.link], ["11", `${ORIGIN}/@alice/11`]);
    assertEquals(labels(menu).at(-1), ["Mute…", "Block…", "Report post…"]);
});

Deno.test("mute and block ask first, and undoing them doesn't", () => {
    const asks = (on: boolean) =>
        statusMenu(status(), other, relationship({ muting: on, blocking: on }), ORIGIN)
            .groups.at(-1)?.slice(0, 2).map((item) => item.asks === true);

    assertEquals([asks(false), asks(true)], [[true, true], [false, false]]);
});
