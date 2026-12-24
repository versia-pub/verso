import { type Client, createClient } from "../../api/mod.ts";
import type { KeyValueStore } from "../../session/context.ts";
import type { App } from "../../ui/app-context.ts";
import { type Autosave, createAutosave } from "./autosave.ts";
import { draftClash, moveDraft } from "./composer-draft.ts";
import type { Draft } from "./drafts.ts";

/** What a `DraftAccount` is made from. */
export type DraftAccountOptions = {
    readonly app: Pick<App, "session" | "client">;
    readonly store: KeyValueStore;
    /** The account the draft starts under. */
    readonly id: string;
    /** Called when a draft can't be saved, moved or checked. */
    readonly onError: () => void;
    /** Which drafts autosave deletes rather than keeps, if not the empty ones. */
    readonly discards?: (draft: Draft) => boolean;
};

/** The account a draft is saved under and posted as. */
export class DraftAccount {
    readonly #app: DraftAccountOptions["app"];
    readonly #store: KeyValueStore;
    readonly #onError: () => void;
    readonly #discards: DraftAccountOptions["discards"];
    #autosave: Autosave;

    /** The account's id. */
    id = $state("");
    /** The account the viewer chose, which has a draft for this already and waits on a decision. */
    clashWith = $state<string>();

    /** The client of `id`: the app's for the current account, one with its token otherwise. */
    readonly client = $derived.by((): Client | undefined => {
        const { session } = this.#app;
        if (this.id === session.currentId) return this.#app.client;

        const token = session.accounts.find(({ id }) => id === this.id)?.token;

        return token === undefined ? undefined : createClient(location.origin, { token });
    });

    constructor(options: DraftAccountOptions) {
        this.#app = options.app;
        this.#store = options.store;
        this.#onError = options.onError;
        this.#discards = options.discards;
        this.id = options.id;
        this.#autosave = this.#autosaveFor(this.id);
    }

    /** Saves `draft` a moment later. */
    schedule(draft: Draft): void {
        this.#autosave.schedule(draft);
    }

    /** Drops the change waiting to be saved. */
    cancel(): void {
        this.#autosave.cancel();
    }

    /** Saves now, if a change is waiting. */
    flush(): void {
        this.#autosave.flush();
    }

    /**
     * Moves `draft` to the account `id`, and returns the draft to show. If `id` has a draft of its
     * own for this, nothing moves until `resolveClash`. Choosing the current account cancels that.
     */
    switchTo(id: string, draft: Draft): Draft | undefined {
        const { accounts } = this.#app.session;
        if (!accounts.some((account) => account.id === id)) return undefined;

        this.clashWith = undefined;
        if (id === this.id) return undefined;

        try {
            if (draftClash(this.#store, id, draft)) {
                this.#autosave.flush();
                this.clashWith = id;

                return undefined;
            }
        } catch {
            this.#onError();
        }

        return this.#moveTo(id, false, draft);
    }

    /** Moves `draft` to the account that has a draft for this already, over it or beside it. */
    resolveClash(keepBoth: boolean, draft: Draft): Draft | undefined {
        const id = this.clashWith;
        if (id === undefined) return undefined;

        this.clashWith = undefined;

        return this.#moveTo(id, keepBoth, draft);
    }

    #moveTo(id: string, keepBoth: boolean, draft: Draft): Draft {
        let shown = draft;

        this.#autosave.cancel();
        try {
            shown = moveDraft(this.#store, this.id, id, draft, { keepBoth }) ?? draft;
        } catch {
            this.#onError();
        }

        this.id = id;
        this.#autosave = this.#autosaveFor(id);

        return shown;
    }

    #autosaveFor(accountId: string): Autosave {
        return createAutosave({
            store: this.#store,
            accountId,
            onError: this.#onError,
            ...(this.#discards && { discards: this.#discards }),
        });
    }
}
