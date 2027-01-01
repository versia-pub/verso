/**
 * What a notification row says in words, and the picture it shows.
 * @module
 */
import type { CustomEmoji, MediaAttachment, NotificationGroup, Status } from "../../api/mod.ts";
import { withoutLeadMentions } from "../../ui/status/html.ts";
import { compactMedia } from "../../ui/status/media.ts";
import { clip, plainText } from "../../ui/status/plain-text.ts";
import { quotedStatus } from "../../ui/status/quote.ts";
import { quoteNotice } from "../../ui/status/thread.ts";
import { replyExcerpt } from "../compose/reply-excerpt.ts";
import { accountCount } from "./row.ts";
import { summary } from "./summary.ts";

/** Words from a post, which are shown apart from ours as they have their own language. */
export type Words = {
    readonly text: string;
    /** The post's language, or null if unknown or the words are our name for its media. */
    readonly language: string | null;
    readonly emojis: readonly CustomEmoji[];
    /** Whether `text` is the post's content warning. */
    readonly warning: boolean;
};

/** The words of a notification row. */
export type RowText = {
    /** The account to name; undefined when nobody is named. */
    readonly lead: string | undefined;
    /** How many more accounts than `lead`. */
    readonly others: number;
    /** What stands in the name's place in a row that never names anyone. */
    readonly message?: string;
    /** Our words, which come before `words`, or "" for none. */
    readonly action: string;
    /** The custom emoji that `action` names. */
    readonly actionEmojis?: readonly CustomEmoji[];
    readonly words?: Words;
    /** Whether `words` are what someone said to the viewer, shown bare and not in quotes. */
    readonly direct: boolean;
    /** What a screen reader hears before direct words, like "Mentioned you:". */
    readonly prefix?: string;
    /** The viewer's post that it is about. */
    readonly about?: Words;
    readonly picture?: MediaAttachment;
};

/** What `rowText` reads. */
export type RowSource = {
    readonly group: NotificationGroup;
    /** The status the group is about, if it has one that is known. */
    readonly status: Status | undefined;
    /** The post `status` replies to, if known. */
    readonly parent: Status | undefined;
    readonly viewerId: string;
};

// CSS cuts the lines; these only bound what is in the page.
const EXCERPT = 200;
const DIRECT = 400;

/**
 * The warning of `status`, else its text without the mentions it opens with unless it is only
 * those, else a name for its media; never text behind a warning.
 */
const wordsOf = (status: Status | undefined, max: number): Words | undefined => {
    if (status === undefined) return undefined;

    const bare = { ...status, content: withoutLeadMentions(status.content) };
    const { warning: bareWarning, text: bareText } = replyExcerpt(bare);
    const source = bareWarning === undefined && bareText === "" ? status : bare;
    const { warning, text } = replyExcerpt(source);
    const line = warning ?? text;
    if (line === "") return undefined;

    const written = warning !== undefined || plainText(source.content) !== "";

    return {
        text: clip(line, max),
        language: written ? status.language : null,
        emojis: status.emojis,
        warning: warning !== undefined,
    };
};

/** The post `status` quotes, when it can be shown. */
const shownQuote = (status: Status | undefined): Status | undefined => {
    const quote = status?.quote ?? null;

    return quoteNotice(quote) === null ? quotedStatus(quote) ?? undefined : undefined;
};

/** The picture a row shows of `status`, or undefined when it has none it may show uncovered. */
const pictureOf = (status: Status | undefined): MediaAttachment | undefined => {
    // A content warning covers the media too, and a row has no cover.
    if (status === undefined || status.spoiler_text !== "") return undefined;

    const media = compactMedia(status);

    return media.kind === "thumbs" ? media.items[0] : undefined;
};

/** The picture of a custom emoji a reaction names, like `:blobcat@remote.example:`. */
const reactionEmojis = (
    { emoji, emoji_url }: { readonly emoji: string; readonly emoji_url: string | null },
): CustomEmoji[] =>
    emoji_url === null ? [] : [{
        shortcode: emoji.slice(1, -1),
        url: emoji_url,
        static_url: emoji_url,
        visible_in_picker: false,
        category: null,
    }];

/** What the row of `group` says to the viewer `viewerId`. */
export const rowText = ({ group, status, parent, viewerId }: RowSource): RowText => {
    const shown = status?.reblog ?? status;
    const { actor: lead, action, icon } = summary(group, shown, viewerId);
    const count = accountCount(group);
    // An edit of a quoted post is about that post, not the viewer's own that quotes it.
    const subject = group.type === "quoted_update" ? shownQuote(shown) : shown;
    const excerpt = wordsOf(subject, EXCERPT);
    const base = {
        lead,
        others: lead === undefined ? 0 : count - 1,
        picture: pictureOf(subject),
    };

    const row = (ours: string, words?: Words): RowText => ({
        ...base,
        action: ours,
        words,
        direct: false,
    });

    const ofPost = (verb: string, fallback: string): RowText =>
        excerpt === undefined ? row(`${verb} ${fallback}`) : row(verb, excerpt);

    const toViewer = (label: string, about?: Words): RowText => {
        const words = wordsOf(shown, DIRECT);
        if (lead === undefined || words === undefined) return { ...row(label), about };

        return { ...base, action: "", words, direct: true, prefix: `${label}:`, about };
    };

    switch (group.type) {
        case "favourite":
            return ofPost("Liked", "your post");
        case "reblog":
            return ofPost("Boosted", "your post");
        case "reaction": {
            const reaction = count === 1 ? group.emojis?.[0] : undefined;
            const reacted = reaction === undefined ? "Reacted" : `Reacted ${reaction.emoji}`;

            return {
                ...ofPost(`${reacted} to`, "your post"),
                actionEmojis: reaction && reactionEmojis(reaction),
            };
        }
        case "follow":
            return row("Followed you");
        case "follow_request":
            return row("Wants to follow you");
        case "update":
            return ofPost("Edited", "a post");
        case "quoted_update": {
            const edited = "Edited a post you quoted";

            return excerpt === undefined ? row(edited) : row(`${edited}:`, excerpt);
        }
        case "admin.sign_up":
            return row("Signed up");
        case "admin.report":
            return row("Filed a report");
        case "poll":
            return { ...row("", excerpt), message: action };
        case "severed_relationships":
        case "moderation_warning":
            return { ...row(""), message: action };
        case "mention":
            return icon === "reply"
                ? toViewer("Replied to you", wordsOf(parent, EXCERPT))
                : toViewer("Mentioned you");
        case "quote":
            return toViewer("Quoted your post", wordsOf(shownQuote(shown), EXCERPT));
        case "status":
            return toViewer("Posted");
    }
};
