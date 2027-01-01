/**
 * The posts being sent or failed, which stay here until the server takes them or they are let go.
 * @module
 */
import { untrack } from "svelte";
import { ApiError, type Status } from "../api/mod.ts";
import { messageOf } from "../errors.ts";
import type { Submitted } from "../features/compose/submit.ts";
import type { StoredAccount } from "../session/accounts.ts";
import { wait } from "../timers.ts";
import type { ComposerTarget } from "../features/compose/target.ts";
import { capitalised } from "../ui/status/labels.ts";
import type { Toasts } from "../ui/toasts.ts";

export type OutboxPost = {
    /** A UUID: also the id of its saved draft and its `Idempotency-Key`. */
    readonly id: string;
    readonly accountId: string;
    /** The preview, whose own id is `pending:<id>`. */
    readonly status: Status;
    readonly state: "posting" | "failed";
    /** Why it failed, without a full stop. */
    readonly reason?: string;
    /** Opens it in the composer. */
    readonly target: ComposerTarget;
    /** Whether it is set to post later, which has no row unless it failed and isn't saved. */
    readonly scheduled: boolean;
    /** Whether its draft is on the device. If it isn't, a failed post never leaves on its own. */
    readonly saved: boolean;
};

/** A post as it is handed to the outbox. */
export type NewOutboxPost = Omit<OutboxPost, "state" | "reason">;

/** What the outbox works with. */
export type OutboxContext = {
    /** The current account's id. Reactive, as `accounts` is. */
    readonly currentId: () => string | undefined;
    /** The signed-in accounts. */
    readonly accounts: () => readonly Pick<StoredAccount, "id" | "acct">[];
    readonly toasts: Pick<Toasts, "show" | "dismiss">;
    /** Called with each new status, whichever account posted it. */
    readonly onPosted: (status: Status, accountId: string) => void;
    readonly open: (target: ComposerTarget) => void;
    readonly announce: (text: string) => void;
    /** Waits `ms` milliseconds, so tests don't. Defaults to `wait`. */
    readonly wait?: (ms: number) => Promise<void>;
};

/** A stalled request would otherwise hide a similar post made on another device. */
const longestHold = 10_000;

/** Why a try failed, as a sentence of its own with no status code. */
export const failureReason = (error: unknown): string => {
    // What `fetch` throws when there is no answer.
    if (error instanceof TypeError) return "Can’t reach the server.";

    const message = error instanceof ApiError
        ? [error.error, error.description].filter(Boolean).join(": ")
        : messageOf(error);

    const reason = capitalised(message.replace(/[.\s]+$/, ""));
    if (reason === "") return "The server gave no reason.";

    return /[.!?…。！？]["”'’)]?$/.test(reason) ? reason : `${reason}.`;
};

/** Whether `status`, from the stream, may be what `post` is becoming. */
const looksLike = (status: Status, post: OutboxPost): boolean => {
    const preview = post.status;
    const media = preview.media_attachments;

    return status.reblog === null && status.account.id === post.accountId &&
        status.in_reply_to_id === preview.in_reply_to_id &&
        status.visibility === preview.visibility &&
        status.spoiler_text === preview.spoiler_text &&
        status.media_attachments.length === media.length &&
        status.media_attachments.every(({ id }, index) => id === media[index]?.id);
};

/** The posts of every signed-in account that the server hasn't taken yet. */
export class Outbox {
    readonly #context: OutboxContext;
    /** Newest first. */
    #posts = $state.raw<readonly OutboxPost[]>([]);
    #replies = $state.raw<readonly string[]>([]);
    #posted = $state(0);
    /** What sends each post. */
    readonly #runs = new Map<string, () => Promise<Submitted>>();
    /** Resolves when the latest try of each post settles. */
    readonly #tries = new Map<string, Promise<void>>();
    /** The error toast of each failed post. Posts can share one, as a message shows once. */
    readonly #toasts = new Map<string, number>();

    /** Create it while a component initialises: it keeps effects that follow the session. */
    constructor(context: OutboxContext) {
        this.#context = context;

        $effect(() => {
            context.currentId();
            this.#replies = [];
        });

        // Signing out drops the account's posts.
        $effect(() => {
            const signedIn = new Set(context.accounts().map(({ id }) => id));

            untrack(() => {
                for (const { id, accountId } of this.#posts) {
                    if (!signedIn.has(accountId)) this.#remove(id);
                }
            });
        });
    }

    /** The ids of the current account's replies posted since it became current. */
    get replies(): readonly string[] {
        return this.#replies;
    }

    /** How many posts the server has taken. */
    get posted(): number {
        return this.#posted;
    }

    /** The rows of the account `accountId`, newest first. */
    of(accountId: string): readonly OutboxPost[] {
        return this.#posts.filter((post) =>
            // A scheduled post has a row only if its draft would be lost without one.
            post.accountId === accountId && (!post.scheduled || !post.saved)
        );
    }

    /** Whether the draft `draftId` is being sent or has failed. */
    holds(draftId: string): boolean {
        return this.#posts.some(({ id }) => id === draftId);
    }

    /** Sends `post` with `run`, which is called again on each retry. */
    send(post: NewOutboxPost, run: () => Promise<Submitted>): void {
        this.#runs.set(post.id, run);
        this.#posts = [{ ...post, state: "posting" }, ...this.#posts];
        this.#announcePosting(post);
        this.#tries.set(post.id, this.#try(post.id, run));
    }

    /** Gives the post `id` a new preview and target, as after its media was uploaded again. */
    revise(id: string, changes: Pick<OutboxPost, "status" | "target">): void {
        const post = this.#posts.find((candidate) => candidate.id === id);
        if (post !== undefined) this.#replace({ ...post, ...changes });
    }

    /** Sends the failed post `id` again. */
    retry(id: string): void {
        const post = this.#failedPost(id);
        const run = this.#runs.get(id);
        if (post === undefined || run === undefined) return;

        this.#releaseToast(id);
        this.#replace({ ...post, state: "posting", reason: undefined });
        this.#announcePosting(post);
        this.#tries.set(id, this.#try(id, run));
    }

    /** Removes the failed post `id`. Its draft stays, if it was saved. */
    dismiss(id: string): void {
        if (this.#failedPost(id) !== undefined) this.#remove(id);
    }

    /** Removes the failed post `id` and opens the composer on its draft. */
    edit(id: string): void {
        const post = this.#failedPost(id);
        if (post === undefined) return;

        // They would cover the composer, and the other rows still say what failed.
        for (const { id } of this.of(post.accountId)) this.#releaseToast(id);
        this.#remove(id);
        this.#context.open({ ...post.target, draftId: post.id, accountId: post.accountId });
    }

    /**
     * A promise that resolves once the posts that `status` looks like have settled, at most
     * `longestHold` later, or `undefined` if none is being sent. The stream often beats the
     * response, which would show a post twice.
     */
    delay(status: Status): Promise<void> | undefined {
        const tries = this.#posts
            .filter((post) =>
                post.state === "posting" && !post.scheduled && looksLike(status, post)
            )
            .map(({ id }) => this.#tries.get(id));

        if (tries.length === 0) return undefined;

        const settled = Promise.all(tries).then(() => {});

        return Promise.race([settled, (this.#context.wait ?? wait)(longestHold)]);
    }

    #announcePosting(post: NewOutboxPost): void {
        if (this.#hasRow(post)) this.#context.announce("Posting…");
    }

    async #try(id: string, run: () => Promise<Submitted>): Promise<void> {
        let result: Submitted;

        try {
            result = await run();
        } catch (error) {
            this.#fail(id, error);

            return;
        }
        this.#succeed(id, result);
    }

    // One synchronous step, so the real post replaces the row in one render.
    #succeed(id: string, result: Submitted): void {
        const answered = this.#answered(id);
        if (answered === undefined) return;

        const { post, acct } = answered;
        const { toasts, announce, onPosted, currentId } = this.#context;
        const row = this.#hasRow(post);

        this.#remove(id);
        this.#posted++;
        if (result.kind === "posted") {
            const { status } = result;
            if (status.in_reply_to_id !== null && post.accountId === currentId()) {
                this.#replies = [...this.#replies, status.id];
            }
            onPosted(status, post.accountId);
        }

        if (row) announce("Posted.");
        else toasts.show(post.scheduled ? "Scheduled your post." : `Posted as @${acct}.`);
    }

    #fail(id: string, error: unknown): void {
        const answered = this.#answered(id);
        if (answered === undefined) return;

        const { post, acct } = answered;
        const { toasts } = this.#context;
        const reason = failureReason(error);

        const row = this.#hasRow(post);

        if (!row && post.saved) {
            this.#remove(id);
            toasts.show(
                post.scheduled
                    ? `Couldn’t schedule your post. ${reason} It’s in Drafts.`
                    : `Couldn’t post as @${acct}. ${reason} It’s in Drafts.`,
                "error",
            );

            return;
        }

        this.#replace({ ...post, state: "failed", reason });

        const message = row
            ? "Couldn’t post."
            : post.accountId !== this.#context.currentId()
            ? `Couldn’t post as @${acct}. ${reason}`
            : `Couldn’t schedule your post. ${reason}`;
        // Posts with the same message share a toast, so its button sends each of them.
        const run = (): void => {
            for (const [failed, shown] of [...this.#toasts]) {
                if (shown === toast) this.retry(failed);
            }
        };
        const toast = toasts.show(message, "error", { label: "Retry", run });
        this.#toasts.set(id, toast);
    }

    /** The post a try answered for, unless its account signed out meanwhile. */
    #answered(id: string): { post: OutboxPost; acct: string } | undefined {
        const post = this.#posts.find((candidate) => candidate.id === id);
        if (post === undefined) return undefined;

        const account = this.#context.accounts().find((other) => other.id === post.accountId);
        if (account === undefined) {
            this.#remove(id);

            return undefined;
        }

        return { post, acct: account.acct };
    }

    /** Asked again when a try settles, as the viewer may have switched accounts by then. */
    #hasRow({ scheduled, accountId }: NewOutboxPost): boolean {
        return !scheduled && accountId === this.#context.currentId();
    }

    #failedPost(id: string): OutboxPost | undefined {
        return this.#posts.find((post) => post.id === id && post.state === "failed");
    }

    #replace(next: OutboxPost): void {
        this.#posts = this.#posts.map((post) => post.id === next.id ? next : post);
    }

    #remove(id: string): void {
        this.#releaseToast(id);
        this.#runs.delete(id);
        this.#tries.delete(id);
        this.#posts = this.#posts.filter((post) => post.id !== id);
    }

    /** Takes the post's error toast away, unless another failed post shares it. */
    #releaseToast(id: string): void {
        const toast = this.#toasts.get(id);
        if (toast === undefined) return;

        this.#toasts.delete(id);
        if (![...this.#toasts.values()].includes(toast)) this.#context.toasts.dismiss(toast);
    }
}
