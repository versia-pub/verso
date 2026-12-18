/**
 * Remote statuses, as Verso receives them, sent or fetched, as Versia Notes.
 * @see https://versia.pub/extensions/social#note
 * @module
 */
import { getLogger } from "@logtape/logtape";
import { v0_7 } from "@versia/protocol";
import { findAccounts } from "../accounts/account_queries.ts";
import { knownUser } from "../accounts/federation.ts";
import { accountUrl } from "../accounts/render.ts";
import { isWider, type Visibility } from "../kernel/visibility.ts";
import { setNoteEmojis } from "../emojis/emoji_queries.ts";
import { keepRemoteEmojis } from "../emojis/emojis.ts";
import { remoteEmojisOf } from "../emojis/versia.ts";
import type { Known, Sender } from "../federation/registry.ts";
import { isRemoteFailure } from "../federation/resolver.ts";
import { isDiscardedVersion } from "../federation/versions.ts";
import { hasFollowers } from "../graph/follows.ts";
import { PermanentFailure } from "../jobs/worker.ts";
import { attachedTo, attachRemote, changesRemoteAttachments } from "../media/attachments.ts";
import { maxUrlLength, remoteMedia } from "../media/versia.ts";
import { pollOf } from "../polls/poll_queries.ts";
import { asksAnew } from "../polls/polls.ts";
import { keepRemotePoll, remotePollOf } from "../polls/versia.ts";
import type { Budget, Context } from "../kernel/context.ts";
import { emit } from "../kernel/events.ts";
import { sanitizeHtml, sanitizerVersion, shownHtml, textOfHtml } from "../kernel/html.ts";
import { scanText } from "../kernel/markup.ts";
import {
    findNote,
    findRemoteNote,
    findRemoteNoteAt,
    insertNote,
    keepVersion,
    type NoteRow,
    updateNote,
} from "./note_queries.ts";
import type { NoteReceived } from "./events.ts";
import { countPosted } from "./notes.ts";
import { fetchTotalsLater } from "./totals.ts";

const logger = getLogger(["verso", "notes"]);

/** A status's visibility, from the one Versia's Social extension gives. */
const visibilities = {
    public: "public",
    unlisted: "unlisted",
    subscribers: "private",
    mentions: "direct",
} as const satisfies Record<v0_7.Note["visibility"], Visibility>;

/**
 * The status that `reference` points at, local or remote, if Verso has it, without fetching it.
 * Boosts aren't statuses here.
 */
export const knownNote = async (
    ctx: Context,
    reference: v0_7.Reference,
): Promise<Known | undefined> => {
    // A Share isn't a Note in Versia, so nothing can reply to, quote or like it.
    if (reference.host === ctx.urls.domain) {
        const note = await findNote(ctx, reference.id);
        return note?.instance_id === null && note.reblog_of_id === null
            ? { id: note.id, fetchedAt: null }
            : undefined;
    }

    const note = await findRemoteNoteAt(ctx, reference.host, reference.id);
    // A remote status is always saved with the time it was fetched.
    return note?.reblog_of_id === null
        ? { id: note.id, fetchedAt: note.fetched_at ?? new Date(0) }
        : undefined;
};

/**
 * How many hashtags of a remote status Verso stores. Each costs queries, so a status can't make
 * Verso do unbounded work. Mentions are limited by the settings, as for local statuses.
 */
const remoteTags = 100;

/**
 * The references in a Note : its author, the first accounts it mentions (as many as
 * the settings allow), and the statuses it replies to and quotes.
 */
const referencesIn = (ctx: Context, note: v0_7.Note) => ({
    author: v0_7.parseReference(note.author),
    mentions: [...new Set(note.mentions)].slice(0, ctx.settings.limits.mentions)
        .flatMap((text) => v0_7.parseReference(text) ?? []),
    parent: note.replies_to ? v0_7.parseReference(note.replies_to) : undefined,
    quote: note.quoting ? v0_7.parseReference(note.quoting) : undefined,
});

/**
 * Fetches what a Note references, if Verso doesn't have it; a status is still processed without
 * references that can't be fetched.
 */
const resolveIfAble = async (
    ctx: Context,
    reference: v0_7.Reference,
    type: "User" | "pub.versia:social/Note",
    budget: Budget,
) => {
    try {
        await ctx.federation.resolve(ctx, reference, type, budget);
    } catch (error) {
        if (!isRemoteFailure(error)) throw error;
        logger.warn("Couldn't fetch the {type} {id} on {host}: {error}", {
            type,
            ...reference,
            error,
        });
    }
};

/**
 * Whether a Note that was sent unsolicited is one Verso wants: it is by someone a local user
 * follows, or it mentions, replies to or quotes something local. Others could fill Verso with
 * statuses nobody local would see.
 */
const wanted = async (
    ctx: Context,
    authorId: string | undefined,
    mentions: readonly { readonly id: string; readonly local: boolean }[],
    linked: readonly (NoteRow | undefined)[],
) => mentions.some((mention) => mention.local) ||
    linked.some((note) => note?.instance_id === null) ||
    // Verso stores only follows with a local side, so any follower of a remote user is local.
    (authorId !== undefined && await hasFollowers(ctx, authorId));

/**
 * Whether a Note that was sent unsolicited may be {@link wanted}, judging from what Verso already
 * has, before fetching what it references. Fetched entities are stored, so an unwanted Note mustn't
 * make Verso fetch them.
 */
const mayBeWanted = async (ctx: Context, note: v0_7.Note, sender: Sender) => {
    const references = referencesIn(ctx, note);
    const named = [...references.mentions, references.parent, references.quote];
    if (named.some((reference) => reference?.host === ctx.urls.domain)) return true;
    if (await findRemoteNote(ctx, sender.instanceId, note.id)) return true;

    const author = references.author && await knownUser(ctx, references.author);
    return author !== undefined && await hasFollowers(ctx, author.id);
};

/**
 * The time a remote status's id has: when it was made, so that it sorts by its date however late
 * Verso fetched it, but not after now, nor before 1970, which ids can't hold.
 */
const idTimeOf = (ctx: Context, createdAt: Date): Date =>
    new Date(Math.min(Math.max(createdAt.getTime(), 0), ctx.clock.now().getTime()));

/** The status that `reference` points at, if there is one and Verso has it. */
export const knownNoteRow = async (
    ctx: Context,
    reference: v0_7.Reference | undefined,
): Promise<NoteRow | undefined> => {
    const known = reference && await knownNote(ctx, reference);
    return known && await findNote(ctx, known.id);
};

/**
 * When a version of a status that Verso counts as an edit was made: its `updated_at`, but not in
 * the future, nor before the status was created, or else now.
 */
const editedAt = (ctx: Context, note: v0_7.Note, createdAt: Date): Date => {
    const now = ctx.clock.now();
    if (!note.updated_at) return now;

    const given = Math.max(new Date(note.updated_at).getTime(), createdAt.getTime());
    return new Date(Math.min(given, now.getTime()));
};

/**
 * Saves a remote status sent by `sender`, or updates the stored one, with its custom emojis, media
 * attachments and poll. Mentioned users, and the statuses it replies to or quotes, are omitted if
 * Verso doesn't have them. A mention of a user Verso has links to that user's page, not to where
 * the sender wrote it.
 *
 * A new status is counted, and its totals are fetched later, unless it was fetched to backfill a
 * thread. What it replies to and quotes is never changed by a newer version. A version with an
 * older `updated_at` than the stored one, or another `created_at`, is discarded. A newer version
 * with different content is marked as edited at its `updated_at`, or at the time it is received if
 * it has none, and the previous content is saved in its edit history. A poll's counts changing
 * isn't an edit. A version whose poll has other options or another `multiple_choice`, or that adds
 * or removes a poll, is discarded. A Note wider than what it quotes is refused. A new status, or an
 * edited one, is emitted.
 */
export const receiveNote = async (
    ctx: Context,
    note: v0_7.Note,
    sender: Sender,
): Promise<void> => {
    const references = referencesIn(ctx, note);
    const author = references.author && await knownUser(ctx, references.author);

    const mentions = [];
    for (const reference of references.mentions) {
        const user = await knownUser(ctx, reference);
        if (user) {
            mentions.push({
                id: user.id,
                local: reference.host === ctx.urls.domain,
                reference: v0_7.formatReference(reference),
            });
        }
    }

    const parent = await knownNoteRow(ctx, references.parent);
    const quote = await knownNoteRow(ctx, references.quote);

    const existing = await findRemoteNote(ctx, sender.instanceId, note.id);
    if (!existing && !sender.fetched && !await wanted(ctx, author?.id, mentions, [parent, quote])) {
        return;
    }

    if (author === undefined) throw new PermanentFailure(`Verso doesn't have ${note.author}`);
    if (existing && existing.reblog_of_id !== null) {
        throw new PermanentFailure(`${note.id} on ${sender.domain} is a Share, not a Note`);
    }
    if (existing && existing.account_id !== author.id) {
        throw new PermanentFailure(`${sender.domain} may not give ${note.id} another author`);
    }
    if (
        existing &&
        isDiscardedVersion({ createdAt: existing.created_at, updatedAt: existing.updated_at }, note)
    ) {
        return;
    }

    // What a Note quotes never changes, so an edit is checked against the stored quote.
    const quoted = existing
        ? existing.quote_id === null ? undefined : await findNote(ctx, existing.quote_id)
        : quote;
    if (quoted && isWider(visibilities[note.visibility], quoted.visibility)) {
        throw new PermanentFailure(`${note.id} on ${sender.domain} is wider than what it quotes`);
    }

    // A poll's options can't change, and a status can't gain or lose a poll, because its votes
    // answer them.
    const poll = remotePollOf(note.extensions);
    const previousPoll = existing && await pollOf(ctx, existing.id);
    if (
        existing &&
        (previousPoll === undefined || poll === undefined
            ? previousPoll !== poll
            : asksAnew(previousPoll, poll))
    ) {
        return;
    }

    const rows = await findAccounts(ctx, mentions.map((mention) => mention.id));
    const mentionHrefs = new Map(mentions.flatMap((mention) => {
        const row = rows.find((each) => each.id === mention.id);
        return row ? [[mention.reference, accountUrl(ctx, row)] as const] : [];
    }));
    const html = sanitizeHtml(note.content ?? "", mentionHrefs);
    const changes = {
        visibility: visibilities[note.visibility],
        // Versia sends only HTML.
        content: "",
        content_format: "text/plain" as const,
        content_html: html,
        html_version: sanitizerVersion,
        spoiler_text: note.subject ?? "",
        sensitive: note.is_sensitive,
        url: note.url && note.url.length <= maxUrlLength ? note.url : null,
        updated_at: note.updated_at ? new Date(note.updated_at) : null,
        fetched_at: ctx.clock.now(),
    };
    const mentionIds = mentions.map((mention) => mention.id);
    // They differ in more than case already.
    const tags = scanText(textOfHtml(html), "text/plain").hashtags.slice(0, remoteTags);
    const emojiIds = await keepRemoteEmojis(
        ctx,
        sender.instanceId,
        remoteEmojisOf(note.extensions),
    );
    const files = note.attachments.flatMap((media) => remoteMedia(media, () => true) ?? []);

    if (existing) {
        const edited =
            // Stored before it was sanitised on arrival, it is compared as it was shown.
            changes.content_html !== shownHtml(existing.content_html, existing.html_version) ||
            changes.spoiler_text !== existing.spoiler_text ||
            changes.sensitive !== existing.sensitive ||
            changesRemoteAttachments(ctx, await attachedTo(ctx, existing.id), files);
        if (edited) await keepVersion(ctx, existing);

        // Its audience may change, and with it whether it is counted.
        if (changes.visibility !== existing.visibility) {
            await countPosted(ctx, existing, -1);
            await countPosted(ctx, { ...existing, visibility: changes.visibility }, 1);
        }

        await updateNote(
            ctx,
            existing.id,
            {
                ...changes,
                edited_at: edited ? editedAt(ctx, note, existing.created_at) : existing.edited_at,
            },
            mentionIds,
            tags,
        );
        await setNoteEmojis(ctx, existing.id, emojiIds);
        await attachRemote(ctx, sender.instanceId, existing.id, files);
        await keepRemotePoll(ctx, existing.id, previousPoll, poll);

        if (!edited) return;

        const event: NoteReceived = {
            type: "notes.received",
            noteId: existing.id,
            edited,
            fetched: sender.fetched,
        };
        return await emit(ctx, event);
    }

    const createdAt = new Date(note.created_at);
    const row = await insertNote(
        ctx,
        {
            id: ctx.ids(idTimeOf(ctx, createdAt)),
            account_id: author.id,
            instance_id: sender.instanceId,
            remote_id: note.id,
            ...changes,
            // Versia doesn't provide it.
            language: null,
            in_reply_to_id: parent?.id ?? null,
            in_reply_to_account_id: parent?.account_id ?? null,
            quote_id: quote?.id ?? null,
            created_at: createdAt,
            edited_at: null,
        },
        mentionIds,
        tags,
    );
    await setNoteEmojis(ctx, row.id, emojiIds);
    await attachRemote(ctx, sender.instanceId, row.id, files);
    await keepRemotePoll(ctx, row.id, undefined, poll);
    await countPosted(ctx, row, 1);
    if (!sender.backfill) await fetchTotalsLater(ctx, row);

    const event: NoteReceived = {
        type: "notes.received",
        noteId: row.id,
        edited: false,
        fetched: sender.fetched,
    };
    await emit(ctx, event);
};

/**
 * Fetches what a Note sent by `sender` references, before its transaction, unless it was sent
 * unsolicited and isn't wanted: its author, mentioned users, and the statuses it replies to and
 * quotes.
 */
export const prepareNote = async (
    ctx: Context,
    note: v0_7.Note,
    sender: Sender,
    budget: Budget,
): Promise<void> => {
    if (!sender.fetched && !await mayBeWanted(ctx, note, sender)) return;

    const { author, mentions, parent, quote } = referencesIn(ctx, note);
    // Without its author, the status can't be stored, so it is retried later.
    if (author) await ctx.federation.resolve(ctx, author, "User", budget);

    for (const mention of mentions) await resolveIfAble(ctx, mention, "User", budget);
    if (parent) await resolveIfAble(ctx, parent, "pub.versia:social/Note", budget);
    if (quote) await resolveIfAble(ctx, quote, "pub.versia:social/Note", budget);
};
