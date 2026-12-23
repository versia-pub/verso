/**
 * A composer's draft, its autosave and handing it off to be posted.
 * @module
 */
import type { Client } from "../../api/mod.ts";
import { deleteDraft, type Draft, emptyDraft, listDrafts } from "./drafts.ts";
import { deviceStore } from "../../session/stored.ts";
import { otherDrafts } from "./draft-list.ts";
import { checkFile, draftMedia, emptyPoll, moved, undescribed } from "./attachments.ts";
import type { KeyValueStore } from "../../session/context.ts";
import type { Focus } from "./focus.ts";
import { Uploads } from "./media.ts";
import type { App } from "../../ui/app-context.ts";
import type { ComposerTarget } from "./target.ts";
import { remaining } from "./count.ts";
import { loadDraft } from "./composer-draft.ts";
import { DraftAccount } from "./draft-account.svelte.ts";
import { type PendingUpload, PendingUploads } from "./composer-uploads.svelte.ts";
import { composeLimits } from "./limits.ts";
import { SCHEDULE_LEAD_TEXT, scheduleProblem } from "./schedule.ts";
import { pickSplash } from "./splash.ts";
import { canSubmit } from "./submit.ts";
import { EmojiState } from "./emoji-state.svelte.ts";
import type { Emoji } from "./emoji-catalog.ts";
import { Suggestions } from "./suggestions.ts";
import { handOff, type HandOffApp } from "./hand-off.ts";

/** What a composer reads of the app. */
export type ComposerApp = HandOffApp & Pick<App, "instance" | "client">;

export type ComposerOptions = {
    readonly app: ComposerApp;
    /** What the draft answers or quotes, asked for whenever a draft is loaded. */
    readonly target?: () => ComposerTarget;
    /** Replaces the editor's text. */
    readonly setText: (text: string) => void;
    /** Called once the draft is handed off to be posted. */
    readonly onSent?: () => void;
    /** Where drafts and emoji choices are kept. Defaults to the device's storage. */
    readonly store?: KeyValueStore;
};

/** One draft of one account, as the composer shows it. */
export class ComposerState {
    readonly #app: ComposerApp;
    readonly #options: ComposerOptions;
    readonly #store: KeyValueStore;
    readonly #account: DraftAccount;
    readonly #uploads = new PendingUploads();
    #warned = false;
    #askedAlt = false;
    #destroyed = false;
    /** The outbox has the draft, so nothing may save it again. */
    #sent = false;

    /** Empty until the constructor loads it. */
    draft = $state.raw<Draft>(emptyDraft("public"));
    /** Whether to ask for descriptions before posting media without them. */
    askAlt = $state(false);
    /** Changes when the saved drafts of the account do, for what `otherDrafts` is derived into. */
    draftsVersion = $state(0);

    readonly #draftId = $derived(this.draft.id);
    readonly limits = $derived.by(() => composeLimits(this.#app.instance));
    /** Whether another file may be attached: no poll and room under the attachment limit. */
    readonly canAddMedia = $derived(
        this.draft.poll === null &&
            this.draft.media.length + this.pending.length < this.limits.mediaAttachments,
    );
    /** Whether a poll may be added: none yet, and no media or uploads. */
    readonly canStartPoll = $derived(
        this.draft.poll === null && this.draft.media.length === 0 && this.pending.length === 0,
    );
    readonly left = $derived(
        remaining(this.draft.text, this.draft.spoiler, this.limits.characters),
    );
    readonly disabled = $derived(
        this.clashWith !== undefined || this.pending.length > 0 ||
            !canSubmit(this.draft, this.limits) ||
            scheduleProblem(this.draft.scheduledAt, new Date()) === "soon",
    );
    /** Whether the draft is set to post later. */
    readonly scheduled = $derived(this.draft.scheduledAt !== null);
    /** What the post's field shows while empty, the same in the editor and in Markdown mode. */
    readonly placeholder = pickSplash();
    /** The skin tone, recent emoji and catalog of the emoji picker. */
    readonly emoji: EmojiState;
    readonly suggestions = $derived(
        this.client &&
            new Suggestions(this.client, this.accountId, {
                recent: () => this.emoji.recent,
                catalog: () => this.emoji.catalog,
                tone: () => this.emoji.tone,
            }),
    );

    constructor(options: ComposerOptions) {
        this.#app = options.app;
        this.#options = options;
        this.#store = options.store ?? deviceStore();
        this.emoji = new EmojiState({
            store: this.#store,
            accountId: () => this.accountId,
            client: () => this.client,
            onError: () =>
                this.#app.toasts.show("Couldn't keep your emoji choices on this device.", "error"),
        });

        const { session } = options.app;
        const wanted = options.target?.().accountId;
        this.#account = new DraftAccount({
            app: options.app,
            store: this.#store,
            id: wanted !== undefined && session.accounts.some(({ id }) => id === wanted)
                ? wanted
                : session.currentId ?? "",
            onError: () => this.#warn(),
        });
        this.draft = this.#load();
    }

    /** The account the draft is saved under and posted as. */
    get accountId(): string {
        return this.#account.id;
    }

    /** The account the viewer chose, which has a draft for this already and waits on a decision. */
    get clashWith(): string | undefined {
        return this.#account.clashWith;
    }

    /** The client of `accountId`: the app's for the current account, one with its token otherwise. */
    get client(): Client | undefined {
        return this.#account.client;
    }

    /** The files being uploaded, oldest first. */
    get pending(): readonly PendingUpload[] {
        return this.#uploads.items;
    }

    /** The account's other drafts with something in them that aren't being sent, newest first. */
    otherDrafts(): Draft[] {
        void this.draftsVersion;

        try {
            return otherDrafts(listDrafts(this.#store, this.accountId), this.#draftId)
                .filter(({ id }) => !this.#app.outbox.holds(id));
        } catch {
            // A derived may not change state, as the toast does.
            queueMicrotask(() => this.#warn());

            return [];
        }
    }

    /** Deletes the saved draft `id` of this account, which is never the one being written. */
    deleteDraft(id: string): void {
        if (id === this.draft.id) return;

        try {
            deleteDraft(this.#store, this.accountId, id);
        } catch {
            this.#warn();
        }
        this.draftsVersion++;
    }

    /** Applies `changes` to the draft and saves it a moment later. */
    change(changes: Partial<Draft>): void {
        if (this.#sent) return;

        this.draft = { ...this.draft, ...changes };
        this.#account.schedule(this.draft);
    }

    /** Saves the draft now, if a change is waiting. */
    flush(): void {
        this.#account.flush();
    }

    /** Takes the draft saved for the target again, as after another composer changed it. */
    reload(): void {
        if (this.#destroyed || this.#sent) return;

        const { text } = this.draft;

        this.draft = this.#load();
        if (this.draft.text !== text) this.#options.setText(this.draft.text);
    }

    /**
     * Moves the draft to the account `id`, which posts it from now on. If `id` has a draft of its
     * own for this, nothing moves until `resolveClash`. Choosing the current account cancels that.
     */
    switchAccount(id: string): void {
        if (this.#sent) return;

        this.#show(this.#account.switchTo(id, this.draft));
    }

    /** Moves the draft to the account that has a draft for this already, over it or beside it. */
    resolveClash(keepBoth: boolean): void {
        if (this.#sent) return;

        this.#show(this.#account.resolveClash(keepBoth, this.draft));
    }

    /** Uploads the files that fit, and says why the others don't. Refuses with a poll. */
    async addFiles(files: Iterable<File>): Promise<void> {
        const { client } = this;
        if (client === undefined || this.#sent) return;
        if (this.draft.poll !== null) {
            this.#app.toasts.show("Remove the poll to add media.", "error");

            return;
        }

        const uploads = new Uploads(client.media);
        const accountId = this.accountId;
        const started: Promise<void>[] = [];

        for (const file of files) {
            const taken = this.draft.media.length + this.pending.length;
            const reason = checkFile(file, this.limits, taken);
            if (reason !== undefined) {
                this.#app.toasts.show(reason, "error");
                continue;
            }

            started.push(this.#uploads.add(uploads, file, {
                onUploaded: (attachment) => {
                    this.change({
                        media: [...this.draft.media, draftMedia(attachment, accountId)],
                    });
                    this.#askedAlt = false;
                },
                onError: (message) => this.#app.toasts.show(message, "error"),
            }));
        }

        await Promise.all(started);
    }

    /** Stops the upload `key`. What the server already has is left for it to prune. */
    cancelUpload(key: string): void {
        this.#uploads.cancel(key);
    }

    /** Takes the media `id` out of the draft. The upload is left for the server to prune. */
    removeMedia(id: string): void {
        this.change({ media: this.draft.media.filter((item) => item.id !== id) });
    }

    /** Sets the description of the media `id` in the draft, which goes to the server on posting. */
    describeMedia(id: string, description: string): void {
        this.change({
            media: this.draft.media.map((item) => item.id === id ? { ...item, description } : item),
        });
    }

    /** Sets the focus point of the media `id`, which goes to the server on posting. */
    focusMedia(id: string, focus: Focus | null): void {
        this.change({
            media: this.draft.media.map((item) => item.id === id ? { ...item, focus } : item),
        });
    }

    /** Moves the media `id` to index `to` in the draft. */
    moveMedia(id: string, to: number): void {
        const from = this.draft.media.findIndex((item) => item.id === id);
        this.change({ media: moved(this.draft.media, from, to) });
    }

    /** Adds a poll, unless the draft has media or uploads. */
    startPoll(): void {
        if (!this.canStartPoll) return;

        this.change({ poll: emptyPoll(this.limits) });
    }

    /** Takes the poll out of the draft. */
    removePoll(): void {
        this.change({ poll: null });
    }

    /** Changes parts of the poll, if the draft has one. */
    editPoll(changes: Partial<NonNullable<Draft["poll"]>>): void {
        const { poll } = this.draft;
        if (poll !== null) this.change({ poll: { ...poll, ...changes } });
    }

    /** Stops asking for descriptions, so posting goes on at the next try. */
    dismissAltAsk(): void {
        this.askAlt = false;
    }

    /** Hands the draft to the outbox to post or schedule, which leaves the composer spent. */
    post(): void {
        const { client } = this;
        if (client === undefined || this.#sent) return;

        // Read before `disabled`, which is stale once the clock passes the time, and tells the viewer why.
        if (scheduleProblem(this.draft.scheduledAt, new Date()) === "soon") {
            this.#app.toasts.show(`Pick a time ${SCHEDULE_LEAD_TEXT}.`, "error");

            return;
        }
        if (this.disabled) return;

        if (!this.#askedAlt && undescribed(this.draft) > 0) {
            this.#askedAlt = true;
            this.askAlt = true;

            return;
        }

        this.askAlt = false;
        this.#sent = true;
        // Closing would otherwise save the draft under its old id again.
        this.#account.cancel();
        handOff(this.draft, {
            app: this.#app,
            store: this.#store,
            accountId: this.accountId,
            client,
            limits: this.limits,
            emojis: this.emoji.catalog?.loadedCustom ?? [],
            target: this.#options.target?.() ?? {},
        });
        this.#options.onSent?.();
    }

    /** Saves what is waiting and stops the uploads. */
    destroy(): void {
        this.#destroyed = true;
        this.#uploads.destroy();
        this.#account.flush();
    }

    /** Shows the draft that moved with its account, if one did. */
    #show(next: Draft | undefined): void {
        if (next === undefined) return;

        this.draft = next;
        this.draftsVersion++;
    }

    /** Records `emoji` as used. */
    readonly useEmoji = (emoji: Emoji): void => this.emoji.use(emoji);

    #load(): Draft {
        const { session, toasts } = this.#app;
        const target = this.#options.target?.() ?? {};
        const { draft, failed } = loadDraft(
            this.#store,
            this.accountId,
            target,
            session.account?.source.privacy ?? "public",
        );
        if (failed) toasts.show("Couldn't open your saved draft.", "error");
        // A draft that only the target holds would be lost on close.
        if (draft === target.draft) this.#account.schedule(draft);

        return draft;
    }

    #warn(): void {
        if (this.#warned) return;

        this.#warned = true;
        this.#app.toasts.show("Couldn't keep your draft on this device.", "error");
    }
}
