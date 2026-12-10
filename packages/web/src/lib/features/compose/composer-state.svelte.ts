/**
 * A composer's draft, its autosave and posting it.
 * @module
 */
import type { Client, Status } from "../../api/mod.ts";
import { deleteDraft, type Draft, emptyDraft, listDrafts } from "./drafts.ts";
import { deviceStore } from "../../session/stored.ts";
import { otherDrafts } from "./draft-list.ts";
import { checkFile, draftMedia, emptyPoll, moved, rehost, undescribed } from "./attachments.ts";
import type { KeyValueStore } from "../../session/context.ts";
import type { Focus } from "./focus.ts";
import { Uploads } from "./media.ts";
import type { App, ComposerTarget } from "../../ui/app-context.ts";
import { remaining } from "./count.ts";
import { afterPost, loadDraft } from "./composer-draft.ts";
import { DraftAccount } from "./draft-account.svelte.ts";
import { type PendingUpload, PendingUploads } from "./composer-uploads.svelte.ts";
import { composeLimits } from "./limits.ts";
import { SCHEDULE_LEAD_TEXT, scheduleProblem } from "./schedule.ts";
import { canSubmit, submit, type Submitted } from "./submit.ts";
import { EmojiState } from "./emoji-state.svelte.ts";
import { type EmojiSuggestion, Suggestions } from "./suggestions.ts";

/** What a composer reads of the app. */
export type ComposerApp = Pick<App, "session" | "instance" | "client" | "toasts">;

export type ComposerOptions = {
    readonly app: ComposerApp;
    /** What the draft answers or quotes, asked for whenever a draft is loaded. */
    readonly target?: () => ComposerTarget;
    /** Replaces the editor's text. */
    readonly setText: (text: string) => void;
    /** Called with the status and the id of the account that posted it, unless the composer is gone. */
    readonly onPosted?: (status: Status, accountId: string) => void;
    /** Called when the server has taken a scheduled post. */
    readonly onScheduled?: () => void;
    /** Whether the composer shows the ask for descriptions that `post` waits on. Defaults to false. */
    readonly askAlt?: boolean;
    /** Where drafts and emoji choices are kept. Defaults to the device's storage. */
    readonly store?: KeyValueStore;
};

/** The file at `url`, which throws if the server doesn't send it. */
const fetchFile = async (url: string): Promise<Blob> => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Couldn't fetch ${url}`);

    return await response.blob();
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

    /** Empty until the constructor loads it. */
    draft = $state.raw<Draft>(emptyDraft("public"));
    posting = $state(false);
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
        this.posting || this.clashWith !== undefined || this.pending.length > 0 ||
            !canSubmit(this.draft, this.limits) ||
            scheduleProblem(this.draft.scheduledAt, new Date()) === "soon",
    );
    /** Whether the draft is set to post later. */
    readonly scheduled = $derived(this.draft.scheduledAt !== null);
    /** The skin tone, recent emoji and catalog of the emoji picker. */
    readonly emoji: EmojiState;
    readonly suggestions = $derived(
        this.client &&
            new Suggestions(this.client, this.accountId, { recent: () => this.emoji.recent }),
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

    /** The account's other saved drafts with something in them, the latest saved first. */
    otherDrafts(): Draft[] {
        void this.draftsVersion;

        try {
            return otherDrafts(listDrafts(this.#store, this.accountId), this.#draftId);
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
        this.draft = { ...this.draft, ...changes };
        this.#account.schedule(this.draft);
    }

    /** Saves the draft now, if a change is waiting. */
    flush(): void {
        this.#account.flush();
    }

    /** Takes the draft saved for the target again, as after another composer changed it. */
    reload(): void {
        if (this.#destroyed) return;

        const { text } = this.draft;

        this.draft = this.#load();
        if (this.draft.text !== text) this.#options.setText(this.draft.text);
    }

    /**
     * Moves the draft to the account `id`, which posts it from now on. If `id` has a draft of its
     * own for this, nothing moves until `resolveClash`. Choosing the current account cancels that.
     */
    switchAccount(id: string): void {
        if (this.posting) return;

        this.#show(this.#account.switchTo(id, this.draft));
    }

    /** Moves the draft to the account that has a draft for this already, over it or beside it. */
    resolveClash(keepBoth: boolean): void {
        if (this.posting) return;

        this.#show(this.#account.resolveClash(keepBoth, this.draft));
    }

    /** Uploads the files that fit, and says why the others don't. Refuses with a poll. */
    async addFiles(files: Iterable<File>): Promise<void> {
        const { client } = this;
        if (client === undefined || this.posting) return;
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
        if (this.posting) return;

        const from = this.draft.media.findIndex((item) => item.id === id);
        this.change({ media: moved(this.draft.media, from, to) });
    }

    /** Adds a poll, unless the draft has media or uploads. */
    startPoll(): void {
        if (this.posting || !this.canStartPoll) return;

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

    /** Posts or schedules the draft, and starts a new one with the same target. */
    async post(): Promise<void> {
        const { client } = this;
        if (client === undefined || this.posting) return;

        // Read before `disabled`, which is stale once the clock passes the time, and tells the viewer why.
        if (scheduleProblem(this.draft.scheduledAt, new Date()) === "soon") {
            this.#app.toasts.show(`Pick a time ${SCHEDULE_LEAD_TEXT}.`, "error");

            return;
        }
        if (this.disabled) return;

        if (this.#options.askAlt && !this.#askedAlt && undescribed(this.draft) > 0) {
            this.#askedAlt = true;
            this.askAlt = true;

            return;
        }

        this.askAlt = false;
        this.posting = true;
        let result: Submitted | undefined;

        try {
            const uploads = new Uploads(client.media);
            const { media, error } = await this.#rehost(uploads);

            if (error !== undefined) throw error;
            if (!canSubmit(this.draft, this.limits)) return;

            await Promise.all(
                media.map(({ id, description, focus }) => uploads.describe(id, description, focus)),
            );
            result = await submit(client.statuses, this.draft);

            this.#startNext();
        } catch (error) {
            const reason = error instanceof Error && error.message !== ""
                ? `: ${error.message}`
                : "";
            this.#app.toasts.show(`Couldn't post${reason}`, "error");
            result = undefined;
        } finally {
            this.posting = false;
        }

        if (result?.kind === "scheduled") this.#options.onScheduled?.();
        else if (result !== undefined && !this.#destroyed) {
            this.#options.onPosted?.(result.status, this.accountId);
        }
    }

    /** Saves what is waiting and stops `onPosted` from being called. */
    destroy(): void {
        this.#destroyed = true;
        this.#uploads.destroy();
        this.#account.flush();
    }

    /** Rehosts the media the account doesn't own, and puts the result in the draft. */
    async #rehost(uploads: Uploads): ReturnType<typeof rehost> {
        const result = await rehost(
            this.draft.media,
            this.accountId,
            (blob, description) => uploads.upload(blob, { description }),
            fetchFile,
        );
        const { media, dropped } = result;

        if (dropped > 0) {
            const noun = dropped === 1 ? "attachment" : "attachments";
            this.#app.toasts.show(
                `${dropped} ${noun} couldn't be moved to this account and were left out.`,
                "error",
            );
        }
        this.change({ media });

        return result;
    }

    /** Starts the next draft, with the same target, after one was posted. */
    #startNext(): void {
        this.draft = afterPost(this.draft);
        this.#account.schedule(this.draft);
        this.#account.flush();
        this.#options.setText("");
        this.#askedAlt = false;
        this.draftsVersion++;
    }

    /** Shows the draft that moved with its account, if one did. */
    #show(next: Draft | undefined): void {
        if (next === undefined) return;

        this.draft = next;
        this.draftsVersion++;
    }

    /** Records `emoji` as used. */
    readonly useEmoji = (emoji: EmojiSuggestion): void => this.emoji.use(emoji);

    #load(): Draft {
        const { session, toasts } = this.#app;
        const { draft, failed } = loadDraft(
            this.#store,
            this.accountId,
            this.#options.target?.() ?? {},
            session.account?.source.privacy ?? "public",
        );
        if (failed) toasts.show("Couldn't open your saved draft.", "error");

        return draft;
    }

    #warn(): void {
        if (this.#warned) return;

        this.#warned = true;
        this.#app.toasts.show("Couldn't keep your draft on this device.", "error");
    }
}
