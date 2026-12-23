/**
 * The status to show for a draft while it is sent.
 * @module
 */
import {
    type Account,
    type CustomEmoji,
    type MediaAttachment,
    shortcodePattern,
    type Status,
    type Visibility,
} from "../../api/mod.ts";
import type { ComposerTarget } from "./target.ts";
import type { Draft } from "./drafts.ts";
import type { Emoji } from "./emoji-catalog.ts";
import { previewHtml } from "./preview-html.ts";
import { filledOptions } from "./submit.ts";

/** What a preview needs beside its draft. */
export type PreviewOptions = {
    readonly id: string;
    /** The poster's. */
    readonly account: Account;
    /** ISO 8601. */
    readonly createdAt: string;
    /** The instance's custom emoji. Those without a `url` are left out. */
    readonly emojis: readonly Emoji[];
    readonly target: ComposerTarget;
};

const mediaTypes = ["image", "gifv", "video", "audio"] as const;

/** From widest to most private. */
const widths: readonly Visibility[] = ["public", "unlisted", "private", "direct"];

/** The custom emoji that any of `texts` names. */
const usedEmojis = (emojis: readonly Emoji[], texts: readonly string[]): CustomEmoji[] => {
    const code = new RegExp(`:(${shortcodePattern}):`, "g");
    const used = new Set(
        texts.flatMap((text) => [...text.matchAll(code)].map((match) => match[1])),
    );

    return emojis.flatMap(({ shortcode, url }) =>
        url === undefined || !used.has(shortcode)
            ? []
            : [{ shortcode, url, static_url: url, visible_in_picker: true, category: null }]
    );
};

const previewMedia = (media: Draft["media"][number]): MediaAttachment => ({
    id: media.id,
    type: mediaTypes.find((type) => type === media.type) ?? "unknown",
    url: media.url || null,
    preview_url: media.previewUrl,
    remote_url: null,
    meta: media.focus === null ? null : { focus: media.focus },
    description: media.description || null,
    blurhash: null,
});

/** Whom the reply line names. A reply to oneself mentions nobody, as on the server. */
const replyMentions = (parent: Account | undefined, poster: Account): Status["mentions"] => {
    if (parent === undefined || parent.id === poster.id) return [];

    const { id, username, acct, url } = parent;

    return [{ id, username, acct, url }];
};

/** `draft` as the status it is likely to become, with the id `pending:<id>`. */
export const previewStatus = (
    draft: Draft,
    { id, account, createdAt, emojis, target }: PreviewOptions,
): Status => {
    const { replyTo, quoteOf } = target;
    const options = draft.poll === null ? [] : filledOptions(draft);
    const used = usedEmojis(emojis, [draft.text, draft.spoiler, ...options]);
    // The server makes a quote no wider than what it quotes.
    const visibility = quoteOf !== undefined &&
            widths.indexOf(quoteOf.visibility) > widths.indexOf(draft.visibility)
        ? quoteOf.visibility
        : draft.visibility;
    // No page exists yet, and the schema needs an address.
    const address = `urn:uuid:${id}`;

    return {
        id: `pending:${id}`,
        uri: address,
        url: address,
        created_at: createdAt,
        account,
        content: previewHtml(draft.text),
        visibility,
        sensitive: draft.sensitive || draft.spoiler !== "",
        spoiler_text: draft.spoiler,
        media_attachments: draft.media.map(previewMedia),
        mentions: replyMentions(replyTo?.account, account),
        tags: [],
        emojis: used,
        reactions: [],
        reblogs_count: 0,
        favourites_count: 0,
        replies_count: 0,
        quotes_count: 0,
        in_reply_to_id: draft.inReplyToId,
        in_reply_to_account_id: replyTo?.account.id ?? null,
        reblog: null,
        poll: draft.poll === null ? null : {
            id: `pending:${id}`,
            expires_at: new Date(Date.parse(createdAt) + draft.poll.expiresIn * 1000).toISOString(),
            expired: false,
            multiple: draft.poll.multiple,
            votes_count: 0,
            voters_count: 0,
            options: options.map((title) => ({ title, votes_count: 0 })),
            emojis: used,
            voted: false,
            own_votes: [],
        },
        card: null,
        language: draft.language,
        text: null,
        edited_at: null,
        quote: draft.quotedStatusId === null
            ? null
            : { state: "accepted", quoted_status: quoteOf ?? null },
        quote_approval: { automatic: [], manual: [], current_user: "unknown" },
    };
};
