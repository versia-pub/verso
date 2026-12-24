/**
 * Saves a draft a moment after the typing stops, or deletes it if it isn't worth keeping.
 * @module
 */
import type { KeyValueStore } from "../../session/context.ts";
import { deleteDraft, type Draft, saveDraft } from "./drafts.ts";

/** How long the typing pauses before a draft is saved, in milliseconds. */
export const AUTOSAVE_DELAY = 500;

type Timer = ReturnType<typeof setTimeout>;

/** What `createAutosave` needs. `setTimer`, `clearTimer` and `now` are for tests. */
export type AutosaveOptions = {
    readonly store: KeyValueStore;
    readonly accountId: string;
    /** Called when saving fails, such as when the storage is full. */
    readonly onError: (error: unknown) => void;
    /** Whether `draft` isn't worth keeping, which deletes it. Defaults to `isEmpty`. */
    readonly discards?: (draft: Draft) => boolean;
    readonly delay?: number;
    readonly setTimer?: (run: () => void, ms: number) => Timer;
    readonly clearTimer?: (timer: Timer) => void;
    readonly now?: () => Date;
};

/** Saves one draft of an account. */
export type Autosave = {
    /** Saves `draft` after the delay, instead of any draft waiting. */
    schedule(draft: Draft): void;
    /** Saves the draft that is waiting now. */
    flush(): void;
    /** Drops the draft that is waiting without saving it. */
    cancel(): void;
};

/** Whether `draft` has nothing worth keeping. */
export const isEmpty = (draft: Draft): boolean =>
    draft.text.trim() === "" && draft.spoiler.trim() === "" && draft.media.length === 0 &&
    draft.poll === null;

export const createAutosave = (options: AutosaveOptions): Autosave => {
    const {
        store,
        accountId,
        onError,
        discards = isEmpty,
        delay = AUTOSAVE_DELAY,
        setTimer = (run, ms) => setTimeout(run, ms),
        clearTimer = (timer) => clearTimeout(timer),
        now,
    } = options;
    let pending: Draft | undefined;
    let timer: Timer | undefined;

    const stop = (): void => {
        if (timer !== undefined) clearTimer(timer);
        timer = undefined;
    };

    const flush = (): void => {
        stop();
        const draft = pending;
        pending = undefined;
        if (draft === undefined) return;

        try {
            if (discards(draft)) deleteDraft(store, accountId, draft.id);
            else saveDraft(store, accountId, draft, now);
        } catch (error) {
            onError(error);
        }
    };

    return {
        schedule: (draft) => {
            stop();
            pending = draft;
            timer = setTimer(flush, delay);
        },
        flush,
        cancel: () => {
            stop();
            pending = undefined;
        },
    };
};
