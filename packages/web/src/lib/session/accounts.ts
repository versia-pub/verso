/**
 * The accounts signed in on this browser, and which one is current.
 * @module
 */
import { z } from "zod";
import type { KeyValueStore, SessionContext } from "./context.ts";

/** An account kept in the browser, with the token to act as it. */
export type StoredAccount = {
    readonly id: string;
    readonly acct: string;
    readonly token: string;
};

const key = "verso.accounts";

const Stored = z.object({
    version: z.literal(1),
    current: z.string().nullable(),
    accounts: z.array(z.object({ id: z.string(), acct: z.string(), token: z.string() })),
});
type Stored = z.infer<typeof Stored>;

/** What is stored, or nothing if it is missing, isn't JSON or isn't the shape this writes. */
const read = (store: KeyValueStore): Stored => {
    const empty: Stored = { version: 1, current: null, accounts: [] };
    const raw = store.getItem(key);
    if (raw === null) return empty;

    try {
        const parsed = Stored.safeParse(JSON.parse(raw));

        return parsed.success ? parsed.data : empty;
    } catch {
        return empty;
    }
};

const write = (store: KeyValueStore, stored: Stored): void => {
    store.setItem(key, JSON.stringify(stored));
};

/** Every stored account, in the order they were added. */
export const listAccounts = (context: SessionContext): readonly StoredAccount[] =>
    read(context.accounts).accounts;

/** The account requests are made as, or `undefined` if none is. */
export const currentAccount = (context: SessionContext): StoredAccount | undefined => {
    const { current, accounts } = read(context.accounts);

    return accounts.find((account) => account.id === current);
};

/** Stores `account` and makes it current. One with the same id is replaced, to take its new token. */
export const addAccount = (context: SessionContext, account: StoredAccount): void => {
    const { accounts } = read(context.accounts);

    write(context.accounts, {
        version: 1,
        current: account.id,
        accounts: [...accounts.filter(({ id }) => id !== account.id), account],
    });
};

/** Makes the stored account `id` current. */
export const switchTo = (context: SessionContext, id: string): void => {
    const stored = read(context.accounts);
    if (!stored.accounts.some((account) => account.id === id)) {
        throw new Error(`There is no signed-in account ${id}`);
    }

    write(context.accounts, { ...stored, current: id });
};

/** Forgets the stored account `id`. If it was current, the first one left is. */
export const removeAccount = (context: SessionContext, id: string): void => {
    const stored = read(context.accounts);
    const accounts = stored.accounts.filter((account) => account.id !== id);

    write(context.accounts, {
        version: 1,
        current: stored.current === id ? accounts[0]?.id ?? null : stored.current,
        accounts,
    });
};
