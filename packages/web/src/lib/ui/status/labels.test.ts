import { assertEquals } from "@std/assert";
import {
    actionError,
    actionLabel,
    attachmentLabel,
    capitalised,
    compactCount,
    mediaNoun,
    newPostsLabel,
    reactionLabel,
    replyLine,
} from "./labels.ts";

const media = (...types: string[]) => types.map((type) => ({ type })) as never;

Deno.test("a label starts with a capital, keeping the rest as it is", () => {
    assertEquals(capitalised("image"), "Image");
    assertEquals(capitalised("GIF"), "GIF");
    assertEquals(capitalised(""), "");
});

Deno.test("a media is named by its type", () => {
    assertEquals(mediaNoun("gifv"), "GIF");
    assertEquals(mediaNoun("something-new"), "file");
});

Deno.test("attachments are named by their type, or counted when there are several", () => {
    assertEquals(attachmentLabel(media()), undefined);
    assertEquals(attachmentLabel(media("image")), "Image");
    assertEquals(attachmentLabel(media("gifv")), "GIF");
    assertEquals(attachmentLabel(media("video")), "Video");
    assertEquals(attachmentLabel(media("audio")), "Audio");
    assertEquals(attachmentLabel(media("unknown")), "File");
    assertEquals(attachmentLabel(media("image", "video", "audio")), "3 attachments");
});

Deno.test("an action is named with its count, in the singular for one, and alone for none", () => {
    assertEquals(actionLabel("Boost", 9, "boost", "boosts", "en-US"), "Boost, 9 boosts");
    assertEquals(actionLabel("Boost", 1, "boost", "boosts", "en-US"), "Boost, 1 boost");
    assertEquals(actionLabel("Boost", 0, "boost", "boosts", "en-US"), "Boost");
    assertEquals(actionLabel("Reply", 1200, "reply", "replies", "en-US"), "Reply, 1.2K replies");
});

Deno.test("a count is shortened", () => {
    assertEquals(compactCount(999, "en-US"), "999");
    assertEquals(compactCount(12_000, "en-US"), "12K");
});

Deno.test("a count is shortened in the locale it is asked for, even after another locale", () => {
    assertEquals(compactCount(1500, "en"), "1.5K");
    assertEquals(compactCount(1500, "de"), "1500");
});

Deno.test("the reply line names a local parent as @user, a remote one with its domain, or falls back", () => {
    const mentions = [{ id: "1", acct: "bob" }, { id: "2", acct: "cy@c.example" }];

    assertEquals(replyLine(mentions, "1"), "Replying to @bob");
    assertEquals(replyLine(mentions, "2"), "Replying to @cy@c.example");
    assertEquals(replyLine(mentions, "3"), "Replying to a post");
});

Deno.test("a reply whose parent is gone says so, whoever it answered", () => {
    const mentions = [{ id: "1", acct: "bob" }];
    const gone = "Replying to a post that's no longer available";

    assertEquals(replyLine(mentions, "1", true), gone);
    assertEquals(replyLine(mentions, null, true), gone);
});

Deno.test("the pill counts the new posts", () => {
    assertEquals(newPostsLabel(1), "1 new post");
    assertEquals(newPostsLabel(3), "3 new posts");
});

Deno.test("a reaction is named by its emoji and count, with colons around a custom one", () => {
    assertEquals(reactionLabel({ name: "🎉", count: 14 }), "🎉 14");
    assertEquals(
        reactionLabel({ name: "blob", count: 6, url: "https://a.example/b.png" }),
        ":blob: 6",
    );
});

Deno.test("a failed action says what it couldn't do, to turn it on or off", () => {
    assertEquals(actionError("favourite", false), "Couldn't like this post. Try again.");
    assertEquals(actionError("favourite", true), "Couldn't remove your like. Try again.");
    assertEquals(actionError("boost", false), "Couldn't boost this post. Try again.");
    assertEquals(actionError("boost", true), "Couldn't undo your boost. Try again.");
    assertEquals(actionError("bookmark", false), "Couldn't bookmark this post. Try again.");
    assertEquals(actionError("bookmark", true), "Couldn't remove your bookmark. Try again.");
});
