/**
 * What the tests of lists and their members set up.
 * @module
 */
import { account } from "../../../../../client-api/testing.ts";
import type { Account } from "../../api/mod.ts";
import { importRunes } from "../../testing/runes.ts";
import { Store } from "../../store/store.ts";

const { ListsState } = await importRunes<typeof import("./lists-state.svelte.ts")>(
    import.meta.resolve("./lists-state.svelte.ts"),
);
const { StoreState } = await importRunes<typeof import("../../store/state.svelte.ts")>(
    import.meta.resolve("../../store/state.svelte.ts"),
);

/** An account of the id `id`. */
export const person = (id: string): Account =>
    ({ ...account, id, username: `p${id}`, acct: `p${id}` }) as unknown as Account;

/** `count` accounts. */
export const people = (count: number): Account[] =>
    Array.from({ length: count }, (_, n) => person(String(n + 1)));

type Answer = readonly Account[] | Error | Promise<readonly Account[]>;

type Answering = {
    lists: InstanceType<typeof ListsState>;
    store: InstanceType<typeof StoreState>;
    /** The id and query of each request for members. */
    asked: unknown[];
};

/** A state of one list whose member requests are answered in turn by `answers`. */
export const answeringMembers = (...answers: Answer[]): Answering => {
    const asked: unknown[] = [];
    const store = new StoreState(new Store());
    const lists = new ListsState(
        {
            lists: {
                list: () =>
                    Promise.resolve([{ id: "7", title: "Kitchen", replies_policy: "list" }]),
                accounts: async (id: string, query: unknown) => {
                    asked.push([id, query]);
                    const answer = await (answers.shift() ?? []);
                    if (answer instanceof Error) throw answer;

                    return { items: answer };
                },
            },
        } as unknown as ConstructorParameters<typeof ListsState>[0],
        store,
    );

    return { lists, store, asked };
};

type Call = { method: string; args: unknown[]; done: PromiseWithResolvers<unknown> };

type OpenCalls = {
    calls: Call[];
    call: (method: string) => (...args: unknown[]) => Promise<unknown>;
    /** The calls made to `method`, oldest first. */
    open: (method: string) => Call[];
};

/** Fake calls that stay open until the test settles them. */
export const openCalls = (): OpenCalls => {
    const calls: Call[] = [];
    const call = (method: string) => (...args: unknown[]) => {
        const done = Promise.withResolvers<unknown>();
        calls.push({ method, args, done });

        return done.promise;
    };
    const open = (method: string) => calls.filter((c) => c.method === method);

    return { calls, call, open };
};

/** Lets what a settled call leads to run. */
export const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

type OpenLists = OpenCalls & Pick<Answering, "lists" | "store">;

/** A state of lists whose requests stay open until the test settles them. */
export const openLists = (): OpenLists => {
    const calls = openCalls();
    const { call } = calls;
    const store = new StoreState(new Store());
    const lists = new ListsState(
        {
            lists: {
                list: call("lists"),
                create: call("create"),
                update: call("update"),
                delete: call("delete"),
                accounts: call("accounts"),
                addAccounts: call("addAccounts"),
                removeAccounts: call("removeAccounts"),
            },
        } as unknown as ConstructorParameters<typeof ListsState>[0],
        store,
    );

    return { ...calls, lists, store };
};
