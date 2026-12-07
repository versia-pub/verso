/**
 * What the inline and the dialog composer share: the draft, its autosave and posting it.
 * @module
 */
import { type Client, createClient, type Status } from "../../api/mod.ts";
import { deviceStore, type Draft, emptyDraft } from "./drafts.ts";
import type { App, ComposerTarget } from "../../ui/app-context.ts";
import { type Autosave, createAutosave } from "./autosave.ts";
import { remaining } from "./count.ts";
import { afterPost, draftClash, loadDraft, moveDraft } from "./composer-draft.ts";
import { composeLimits } from "./limits.ts";
import { canSubmit, submit, type Submitted } from "./submit.ts";
import { Suggestions } from "./suggestions.ts";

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
};

/** One draft of one account, as the composer shows it. */
export class ComposerState {
    readonly #app: ComposerApp;
    readonly #options: ComposerOptions;
    readonly #store = deviceStore();
    #autosave: Autosave;
    #warned = false;
    #destroyed = false;

    /** The account the draft is saved under and posted as. */
    accountId = $state("");
    /** Empty until the constructor loads it. */
    draft = $state.raw<Draft>(emptyDraft("public"));
    posting = $state(false);
    /** The account the viewer chose, which has a draft for this already and waits on a decision. */
    clashWith = $state<string>();

    /** The client of `accountId`: the app's for the current account, one with its token otherwise. */
    readonly client = $derived.by((): Client | undefined => {
        const { session } = this.#app;
        if (this.accountId === session.currentId) return this.#app.client;

        const token = session.accounts.find(({ id }) => id === this.accountId)?.token;

        return token === undefined ? undefined : createClient(location.origin, { token });
    });
    readonly limits = $derived.by(() => composeLimits(this.#app.instance));
    readonly left = $derived(
        remaining(this.draft.text, this.draft.spoiler, this.limits.characters),
    );
    readonly disabled = $derived(
        this.posting || this.clashWith !== undefined || !canSubmit(this.draft, this.limits),
    );
    readonly suggestions = $derived(this.client && new Suggestions(this.client));

    constructor(options: ComposerOptions) {
        this.#app = options.app;
        this.#options = options;

        const { session } = options.app;
        this.accountId = session.currentId ?? "";
        this.#autosave = this.#autosaveFor(this.accountId);
        this.draft = this.#load();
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

    /** Posts or schedules the draft, and starts a new one with the same target. */
    async post(): Promise<void> {
        const { client } = this;
        if (client === undefined || this.disabled) return;

        this.posting = true;
        let result: Submitted | undefined;

        try {
            result = await submit(client.statuses, this.draft);

            this.draft = afterPost(this.draft);
            this.#autosave.schedule(this.draft);
            this.#autosave.flush();
            this.#options.setText("");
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
    }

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
