/**
 * A composer's draft, its autosave, and posting it or saving it as an edit.
 * @module
 */
import type { Client } from "../../api/mod.ts";
import { deleteDraft, type Draft, emptyDraft, listDrafts, notKeptMessage } from "./drafts.ts";
import { deviceStore } from "../../session/stored.ts";
import { otherDrafts } from "./draft-list.ts";
import {
    checkFile,
    draftMedia,
    emptyPoll,
    moved,
    placed,
    undescribed,
    uploadRefusal,
} from "./attachments.ts";
import type { KeyValueStore } from "../../session/context.ts";
import type { Focus } from "./focus.ts";
import { Uploads } from "./media.ts";
import type { App } from "../../ui/app-context.ts";
import type { ComposerTarget, EditTarget } from "./target.ts";
import { remaining } from "./count.ts";
import { loadDraft } from "./composer-draft.ts";
import { DraftAccount } from "./draft-account.svelte.ts";
import { type PendingUpload, PendingUploads } from "./composer-uploads.svelte.ts";
import { composeLimits } from "./limits.ts";
import { SCHEDULE_LEAD_TEXT, scheduleProblem } from "./schedule.ts";
import { pickSplash } from "./splash.ts";
import { canSubmit } from "./submit.ts";
import { EmojiState } from "../emoji/emoji-state.svelte.ts";
import type { Emoji } from "../emoji/emoji-catalog.ts";
import { Suggestions } from "./suggestions.ts";
import { handOff, type HandOffApp } from "./hand-off.ts";
import { canSave, keptState, sameContent } from "./edit.ts";
import { saveEdit } from "./save-edit.ts";

/** What a composer reads of the app. */
export type ComposerApp = HandOffApp & Pick<App, "instance" | "client" | "store">;

export type ComposerOptions = {
    readonly app: ComposerApp;
    /** What the draft answers or quotes, asked for whenever a draft is loaded. */
    readonly target?: () => ComposerTarget;
    /** Replaces the editor's text. */
    readonly setText: (text: string) => void;
    /** Called once the draft is handed off to be posted, or the edit is saved. */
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
    /** The files that failed to upload, with the toast that offers to upload each again. */
    readonly #failed = new Map<File, number>();
    /** The turn in which each uploaded media's file was picked, by id, and the next turn. */
    readonly #picked = new Map<string, number>();
    #nextTurn = 0;
    #warned = false;
    #askedAlt = false;
    #destroyed = false;
    /** The draft is handed off or its edit saved, so nothing may save it again. */
    #sent = false;

    /** Empty until the constructor loads it. */
    draft = $state.raw<Draft>(emptyDraft("public"));
    /** Whether to ask for descriptions before posting media without them. */
    askAlt = $state(false);
    /** Changes when the saved drafts of the account do, for what `otherDrafts` is derived into. */
    draftsVersion = $state(0);
    /** The published status being edited, if the composer was opened to edit one. */
    readonly edit: EditTarget | undefined;
    /** Whether the edit is on its way to the server, while which the draft stays as it is. */
    saving = $state(false);
    /** Whether the draft holds changes to the post that were kept from before. */
    #restored = $state(false);

    readonly #draftId = $derived(this.draft.id);
    readonly limits = $derived.by(() => composeLimits(this.#app.instance));
    /** Whether the draft, or the post it edits, has a poll, which leaves no room for media. */
    readonly hasPoll = $derived.by(() => this.draft.poll !== null || !!this.edit?.status.poll);
    /** Whether another file may be attached: no poll and room under the attachment limit. */
    readonly canAddMedia = $derived(
        !this.hasPoll &&
            this.draft.media.length + this.pending.length < this.limits.mediaAttachments,
    );
    /** Whether a poll may be added: none yet, no media or uploads, and not to a published post. */
    readonly canStartPoll = $derived.by(() =>
        !this.edit && !this.draft.poll && this.draft.media.length === 0 && this.pending.length === 0
    );
    readonly left = $derived(
        remaining(this.draft.text, this.draft.spoiler, this.limits.characters),
    );
    readonly disabled = $derived.by(() => {
        const busy = this.pending.length > 0 || this.saving;
        if (this.edit) {
            return busy || !canSave(this.draft, this.limits) ||
                sameContent(this.draft, this.edit.original);
        }

        return busy || this.clashWith !== undefined || !canSubmit(this.draft, this.limits) ||
            scheduleProblem(this.draft.scheduledAt, new Date()) === "soon";
    });
    /** Set if the draft holds kept changes: `outdated` if the post was edited since they began. */
    readonly keptEdit = $derived.by(() =>
        this.#restored && this.edit ? keptState(this.draft, this.edit.status) : undefined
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
            toasts: options.app.toasts,
        });

        const { session } = options.app;
        const { accountId: wanted, edit } = options.target?.() ?? {};
        this.edit = edit;
        this.#account = new DraftAccount({
            app: options.app,
            store: this.#store,
            id: wanted !== undefined && session.accounts.some(({ id }) => id === wanted)
                ? wanted
                : session.currentId ?? "",
            onError: () => this.#warn(),
            ...(edit && { discards: (draft: Draft) => sameContent(draft, edit.original) }),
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
        if (this.#sent || this.saving) return;

        const draft = { ...this.draft, ...changes };
        const original = this.edit?.original;
        // Back to what the post says, nothing is kept, so a later change starts from the post as it is.
        if (original !== undefined && sameContent(draft, original)) {
            draft.editing = original.editing;
            this.#restored = false;
        }

        this.draft = draft;
        this.#account.schedule(draft);
    }

    /** Saves the draft now, if a change is waiting. */
    flush(): void {
        this.#account.flush();
    }

    /** Takes the draft saved for the target again, as after another composer changed it. */
    reload(): void {
        if (this.#destroyed || this.#sent || this.saving) return;

        const { text } = this.draft;

        this.draft = this.#load();
        if (this.draft.text !== text) this.#options.setText(this.draft.text);
    }

    /** Drops the changes to the post being edited, along with what is stored of them. */
    startOver(): void {
        const original = this.edit?.original;
        if (original === undefined || this.#sent || this.saving) return;

        for (const { key } of [...this.pending]) this.#uploads.cancel(key);
        this.#account.cancel();
        try {
            deleteDraft(this.#store, this.accountId, original.id);
        } catch {
            this.#warn();
        }
        this.draft = original;
        this.#restored = false;
        this.askAlt = false;
        this.#options.setText(original.text);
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
        if (client === undefined || this.#sent || this.saving) return;
        if (this.hasPoll) {
            this.#app.toasts.show(
                this.edit
                    ? "A post with a poll can't have media."
                    : "Remove the poll to add media.",
                "error",
            );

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

            const turn = this.#nextTurn++;
            started.push(this.#uploads.add(uploads, file, {
                onUploaded: (attachment) => {
                    this.#picked.set(attachment.id, turn);
                    this.change({
                        media: placed(
                            this.draft.media,
                            draftMedia(attachment, accountId, file.size),
                            this.#picked,
                        ),
                    });
                    this.#askedAlt = false;
                },
                onError: (thrown) => this.#uploadFailed(file, accountId, thrown),
            }));
        }

        await Promise.all(started);
    }

    /** Says that uploading `file` for `accountId` failed, with a Retry unless it was refused. */
    #uploadFailed(file: File, accountId: string, thrown: unknown): void {
        const refusal = uploadRefusal(file.name, thrown);
        if (refusal === undefined) this.#offerUpload(file, accountId);
        else this.#app.toasts.show(refusal, "error");
    }

    #offerUpload(file: File, accountId: string): void {
        // Files with the same name share a toast, so its button uploads each of them.
        const run = (): void => {
            const files = [...this.#failed].filter(([, id]) => id === toast).map(([kept]) => kept);
            for (const kept of files) this.#failed.delete(kept);
            // `addFiles` sees to a sent post, and says why there is no room any more.
            if (this.#destroyed || this.accountId !== accountId) return;

            // It takes no files now, but can again if the save fails.
            if (this.saving) { for (const kept of files) this.#offerUpload(kept, accountId); }
            else void this.addFiles(files);
        };
        const toast = this.#app.toasts.show(`Couldn't upload ${file.name}.`, "error", {
            label: "Retry",
            run,
        });
        this.#failed.set(file, toast);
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

    /** Posts or schedules the draft, or saves it over the post it edits, leaving this spent. */
    post(): void {
        const { client, edit } = this;
        if (client === undefined || this.#sent || this.saving) return;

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
        if (edit) return void this.#save(edit, client);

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

    async #save(edit: EditTarget, client: Client): Promise<void> {
        // Saving stores the draft itself, and nothing may write it again while the server has it.
        this.#account.cancel();
        this.saving = true;

        this.#sent = await saveEdit(this.draft, {
            app: this.#app,
            store: this.#store,
            accountId: this.accountId,
            client,
            statusId: edit.status.id,
            closed: () => this.#destroyed,
        });
        // A saved composer is spent, and goes on showing that it saves while it closes.
        if (this.#sent) this.#options.onSent?.();
        else this.saving = false;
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
        this.#restored = target.edit !== undefined && draft !== target.edit.original;
        // A draft that only the target holds would be lost on close. Of an edit that says what the
        // post does, this deletes the copy on the device.
        if (draft === target.draft || draft === target.edit?.original) {
            this.#account.schedule(draft);
        }

        return draft;
    }

    #warn(): void {
        if (this.#warned) return;

        this.#warned = true;
        this.#app.toasts.show(notKeptMessage, "error");
    }
}
