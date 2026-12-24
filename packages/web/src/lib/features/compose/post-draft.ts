/**
 * Drafts made from a published status, to edit it or to write it again.
 * @module
 */
import type { Status, StatusSource } from "../../api/mod.ts";
import { defaultPollDuration, draftMedia } from "./attachments.ts";
import { type Draft, draftIdFor, emptyDraft } from "./drafts.ts";
import { normaliseMarkdown, serializeMarkdown } from "./editor/markdown.ts";
import { schema } from "./editor/schema.ts";
import type { ComposeLimits } from "./limits.ts";

/** A line as a paragraph of the server's plain text shows it, without the spaces around it. */
const lineNodes = (line: string, index: number) => [
    ...(index === 0 ? [] : [schema.nodes.hard_break.create()]),
    schema.text(line.replace(/^[ \t]+| +$/g, "")),
];

/** The Markdown the server renders as it renders the plain text `text`. */
const plainMarkdown = (text: string): string => {
    // The serializer trims the end, which would leave a final `\` before a no-break space unescaped.
    // Only a line of spaces and tabs ends a paragraph.
    const paragraphs = text.trimEnd().replace(/\r\n?/g, "\n").split(/\n(?:[ \t]*\n)+/)
        // As markdown-it trims them: a no-break space stays.
        .map((paragraph) => paragraph.replace(/^[ \t\n\f\v]+|(?<![ \t\n\f\v])[ \t\n\f\v]+$/g, ""))
        .filter((paragraph) => paragraph !== "")
        .map((paragraph) =>
            schema.nodes.paragraph.create(null, paragraph.split("\n").flatMap(lineNodes))
        );
    const content = paragraphs.length > 0 ? paragraphs : [schema.nodes.paragraph.create()];

    return serializeMarkdown(schema.nodes.doc.create(null, content));
};

/**
 * The composer's text for a status's `source`. Markdown is kept as written, in Markdown mode if
 * the rich editor would rewrite it.
 */
export const sourceMarkdown = (source: StatusSource): { text: string; markdownMode: boolean } => {
    if (source.content_type !== "text/markdown") {
        return { text: plainMarkdown(source.text), markdownMode: false };
    }

    return {
        text: source.text,
        markdownMode: normaliseMarkdown(source.text).trim() !== source.text.trim(),
    };
};

/** The id of the status `quote` shows, or `null` if it shows none. */
const quotedId = (quote: Status["quote"]): string | null => {
    if (quote === null) return null;

    return "quoted_status" in quote ? quote.quoted_status?.id ?? null : quote.quoted_status_id;
};

/** A draft holding what `status` says, apart from its poll. */
const contentOf = (status: Status, source: StatusSource, accountId: string): Draft => ({
    ...emptyDraft(status.visibility),
    ...sourceMarkdown(source),
    spoiler: source.spoiler_text,
    // A content warning makes a status sensitive by itself.
    sensitive: source.spoiler_text === "" && status.sensitive,
    language: status.language,
    inReplyToId: status.in_reply_to_id,
    quotedStatusId: quotedId(status.quote),
    media: status.media_attachments.map((attachment) => draftMedia(attachment, accountId)),
});

/** The draft that edits `status`, which isn't a boost. */
export const editDraft = (status: Status, source: StatusSource, accountId: string): Draft => ({
    ...contentOf(status, source, accountId),
    id: draftIdFor({ edit: status.id }),
    editing: { id: status.id, base: status.edited_at },
});

/** How long the poll of a status posted at `createdAt` was open, as a new poll may be. */
const pollDuration = (
    createdAt: string,
    expiresAt: string | null,
    limits: ComposeLimits,
): number => {
    if (expiresAt === null) return defaultPollDuration(limits);

    const seconds = Math.round((Date.parse(expiresAt) - Date.parse(createdAt)) / 60_000) * 60;

    return Math.min(Math.max(seconds, limits.pollMinExpiry), limits.pollMaxExpiry);
};

/** A new draft of what `status`, which isn't a boost, says, to post it again. */
export const redraft = (
    status: Status,
    source: StatusSource,
    accountId: string,
    limits: ComposeLimits,
): Draft => {
    const { poll } = status;

    return {
        ...contentOf(status, source, accountId),
        poll: poll === null ? null : {
            options: poll.options.map(({ title }) => title),
            multiple: poll.multiple,
            expiresIn: pollDuration(status.created_at, poll.expires_at, limits),
        },
    };
};
