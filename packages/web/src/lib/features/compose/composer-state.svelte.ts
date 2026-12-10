/**
 * A composer's draft, its autosave and posting it.
 * @module
 */
import { type Client, createClient, type Status } from "../../api/mod.ts";
import { deleteDraft, type Draft, emptyDraft, listDrafts } from "./drafts.ts";
import { deviceStore } from "../../session/stored.ts";
import { otherDrafts } from "./draft-list.ts";
import { checkFile, draftMedia, emptyPoll, moved, rehost, undescribed } from "./attachments.ts";
import type { KeyValueStore } from "../../session/context.ts";
import type { Focus } from "./focus.ts";
import { Uploads } from "./media.ts";
import type { App, ComposerTarget } from "../../ui/app-context.ts";
import { type Autosave, createAutosave } from "./autosave.ts";
import { remaining } from "./count.ts";
import { afterPost, draftClash, loadDraft, moveDraft } from "./composer-draft.ts";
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

/** A file being uploaded. */
export type PendingUpload = {
    readonly key: string;
    readonly name: string;
    readonly type: string;
    /** An object URL of the file. */
    readonly preview: string;
    readonly stage: "uploading" | "processing";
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
    #autosave: Autosave;
    #warned = false;
    #askedAlt = false;
    readonly #aborts = new Map<string, AbortController>();
    #destroyed = false;

    /** The account the draft is saved under and posted as. */
    accountId = $state("");
    /** Empty until the constructor loads it. */
    draft = $state.raw<Draft>(emptyDraft("public"));
    posting = $state(false);
    /** The account the viewer chose, which has a draft for this already and waits on a decision. */
    clashWith = $state<string>();
    /** The files being uploaded, oldest first. */
    pending = $state<PendingUpload[]>([]);
    /** Whether to ask for descriptions before posting media without them. */
    askAlt = $state(false);
    /** Changes when the saved drafts of the account do, for what `otherDrafts` is derived into. */
    draftsVersion = $state(0);

    /** The client of `accountId`: the app's for the current account, one with its token otherwise. */
    readonly client = $derived.by((): Client | undefined => {
        const { session } = this.#app;
        if (this.accountId === session.currentId) return this.#app.client;

        const token = session.accounts.find(({ id }) => id === this.accountId)?.token;

        return token === undefined ? undefined : createClient(location.origin, { token });
    });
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
        this.accountId = wanted !== undefined && session.accounts.some(({ id }) => id === wanted)
            ? wanted
            : session.currentId ?? "";
        this.#autosave = this.#autosaveFor(this.accountId);
        this.draft = this.#load();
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
        this.#autosave.schedule(this.draft);
    }

    /** Saves the draft now, if a change is waiting. */
    flush(): void {
        this.#autosave.flush();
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
        const { accounts } = this.#app.session;
        if (this.posting || !accounts.some((account) => account.id === id)) return;

        this.clashWith = undefined;
        if (id === this.accountId) return;

        try {
            if (draftClash(this.#store, id, this.draft)) {
                this.#autosave.flush();
                this.clashWith = id;

                return;
            }
        } catch {
            this.#warn();
        }

        this.#moveTo(id, false);
    }

    /** Moves the draft to the account that has a draft for this already, over it or beside it. */
    resolveClash(keepBoth: boolean): void {
        const id = this.clashWith;
        if (id === undefined || this.posting) return;

        this.clashWith = undefined;
        this.#moveTo(id, keepBoth);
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

            started.push(this.#upload(uploads, accountId, file));
        }

        await Promise.all(started);
    }

    async #upload(uploads: Uploads, accountId: string, file: File): Promise<void> {
        const key = crypto.randomUUID();
        const controller = new AbortController();
        const preview = URL.createObjectURL(file);
        const { name, type } = file;

        this.#aborts.set(key, controller);
        this.pending = [...this.pending, { key, name, type, preview, stage: "uploading" }];

        try {
            const attachment = await uploads.upload(file, {
                signal: controller.signal,
                onProcessing: () => {
                    this.pending = this.pending.map((item) =>
                        item.key === key ? { ...item, stage: "processing" } : item
                    );
                },
            });

            this.change({ media: [...this.draft.media, draftMedia(attachment, accountId)] });
            this.#askedAlt = false;
        } catch (error) {
            if (!controller.signal.aborted) {
                const reason = error instanceof Error && error.message !== ""
                    ? error.message
                    : "something went wrong";
                this.#app.toasts.show(`Couldn't upload ${name}: ${reason}`, "error");
            }
        } finally {
            this.#aborts.delete(key);
            this.pending = this.pending.filter((item) => item.key !== key);
            URL.revokeObjectURL(preview);
        }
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
            const { media, dropped, error } = await rehost(
                this.draft.media,
                this.accountId,
                (blob, description) => uploads.upload(blob, { description }),
                fetchFile,
            );

            if (dropped > 0) {
                const noun = dropped === 1 ? "attachment" : "attachments";
                this.#app.toasts.show(
                    `${dropped} ${noun} couldn't be moved to this account and were left out.`,
                    "error",
                );
            }
            this.change({ media });
            if (error !== undefined) throw error;
            if (!canSubmit(this.draft, this.limits)) return;

            await Promise.all(
                media.map(({ id, description, focus }) => uploads.describe(id, description, focus)),
            );
            result = await submit(client.statuses, this.draft);

            this.draft = afterPost(this.draft);
            this.#autosave.schedule(this.draft);
            this.#autosave.flush();
            this.#options.setText("");
            this.#askedAlt = false;
            this.draftsVersion++;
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
        for (const controller of this.#aborts.values()) controller.abort();
        for (const { preview } of this.pending) URL.revokeObjectURL(preview);
        this.#autosave.flush();
    }

    #moveTo(id: string, keepBoth: boolean): void {
        this.#autosave.cancel();
        try {
            const moved = moveDraft(this.#store, this.accountId, id, this.draft, { keepBoth });
            if (moved !== undefined) this.draft = moved;
        } catch {
            this.#warn();
        }

        this.accountId = id;
        this.#autosave = this.#autosaveFor(id);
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

    #autosaveFor(accountId: string): Autosave {
        return createAutosave({ store: this.#store, accountId, onError: () => this.#warn() });
    }

    #warn(): void {
        if (this.#warned) return;

        this.#warned = true;
        this.#app.toasts.show("Couldn't keep your draft on this device.", "error");
    }
}
