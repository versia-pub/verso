/**
 * What the tests of the outbox share: an outbox for two accounts, and posts settled from outside.
 * @module
 */
import { ApiError, type Status } from "../api/mod.ts";
import { status } from "../api/testing.ts";
import type { Submitted } from "../features/compose/submit.ts";
import { settle } from "../live/testing.ts";
import { importRunes } from "../testing/runes.ts";
import type { ComposerTarget } from "../features/compose/target.ts";
import { Toasts } from "../ui/toasts.ts";
import type { NewOutboxPost } from "./outbox.svelte.ts";

const { Outbox } = await importRunes<typeof import("./outbox.svelte.ts")>(
    import.meta.resolve("./outbox.svelte.ts"),
);
const { Cell, inRoot } = await importRunes<typeof import("../testing/root.svelte.ts")>(
    import.meta.resolve("../testing/root.svelte.ts"),
);

export const alice = { id: "1", acct: "alice" };
export const bob = { id: "2", acct: "bob" };

export const apiError = (error: string, description?: string): ApiError =>
    new ApiError(422, error, description, undefined);

/** A status by the account `accountId`. */
export const by = (accountId: string, fields: Partial<Status> = {}): Status =>
    status({ account: { ...status().account, id: accountId }, ...fields });

export const post = (id: string, fields: Partial<NewOutboxPost> = {}): NewOutboxPost => {
    const accountId = fields.accountId ?? "1";

    return {
        id,
        accountId,
        status: by(accountId, { id: `pending:${id}` }),
        target: {},
        scheduled: false,
        saved: true,
        ...fields,
    };
};

type Tries = {
    run: () => Promise<Submitted>;
    count: () => number;
    succeed: (posted?: Status) => Promise<void>;
    schedule: () => Promise<void>;
    fail: (error?: unknown) => Promise<void>;
};

/** A `run` whose tries are settled from outside. `succeed` and `fail` settle the latest. */
export const tries = (): Tries => {
    const made: PromiseWithResolvers<Submitted>[] = [];
    const settleLast = async (end: (last: PromiseWithResolvers<Submitted>) => void) => {
        const last = made.at(-1);
        if (last !== undefined) end(last);
        await settle();
    };

    return {
        run: (): Promise<Submitted> => {
            const next = Promise.withResolvers<Submitted>();
            made.push(next);

            return next.promise;
        },
        count: () => made.length,
        succeed: (posted: Status = status()) =>
            settleLast((last) => last.resolve({ kind: "posted", status: posted })),
        schedule: () =>
            settleLast((last) => last.resolve({ kind: "scheduled" } as unknown as Submitted)),
        fail: (error: unknown = new Error("Nope")) => settleLast((last) => last.reject(error)),
    };
};

type Setup = Disposable & {
    outbox: InstanceType<typeof Outbox>;
    posted: [string, string][];
    opened: ComposerTarget[];
    announced: string[];
    /** The waits `delay` started, which end only when a test ends them. */
    holds: { ms: number; end: () => void }[];
    messages: () => string[];
    kinds: () => string[];
    /** Presses the button of the oldest toast. */
    press: () => Promise<void>;
    switchTo: (id: string) => Promise<void>;
    signOut: (id: string) => Promise<void>;
    /** Signs out every account without the effects seeing it. */
    signOutAtOnce: () => void;
    rows: (accountId?: string) => string[];
};

/** An outbox for alice and bob, with alice current. */
export const setup = async (): Promise<Setup> => {
    const current = new Cell<string>("1");
    const accounts = new Cell([alice, bob]);
    const toasts = new Toasts();
    const posted: [string, string][] = [];
    const opened: ComposerTarget[] = [];
    const announced: string[] = [];
    const holds: { ms: number; end: () => void }[] = [];
    let signedOut = false;
    let outbox!: InstanceType<typeof Outbox>;
    const dispose = inRoot(() => {
        outbox = new Outbox({
            currentId: () => current.value,
            // `signedOut` isn't reactive, so no effect drops the posts before an answer does.
            accounts: () => signedOut ? [] : accounts.value ?? [],
            toasts,
            onPosted: (made, accountId) => posted.push([made.id, accountId]),
            open: (target) => opened.push(target),
            announce: (text) => announced.push(text),
            wait: (ms) => new Promise((end) => holds.push({ ms, end })),
        });
    });
    await settle();

    return {
        outbox,
        posted,
        opened,
        announced,
        holds,
        messages: () => toasts.items.map(({ message }) => message),
        kinds: () => toasts.items.map(({ kind }) => kind),
        press: async (): Promise<void> => {
            toasts.press(toasts.items[0].id);
            await settle();
        },
        switchTo: async (id: string): Promise<void> => {
            current.value = id;
            await settle();
        },
        signOut: async (id: string): Promise<void> => {
            accounts.value = (accounts.value ?? []).filter((account) => account.id !== id);
            await settle();
        },
        signOutAtOnce: (): void => void (signedOut = true),
        rows: (accountId = "1") => outbox.of(accountId).map(({ id, state }) => `${id}:${state}`),
        [Symbol.dispose]: (): void => {
            for (const { id } of toasts.items) toasts.dismiss(id);
            dispose();
        },
    };
};
