/**
 * The keys that the store's listeners and changes are given, built and read in one place.
 * @module
 */

const STATUS = "status:";

/** The key of the status with `id`. */
export const statusKey = (id: string): string => `${STATUS}${id}`;

/** The key of the account with `id`. */
export const accountKey = (id: string): string => `account:${id}`;

/** The key of the set of accounts, which changes when an account is added or changes its acct. */
export const ACCOUNTS_KEY = "accounts";

/** The key of the relationship with the account `id`. */
export const relationshipKey = (id: string): string => `relationship:${id}`;

/** The key of the notification group with `key`. */
export const groupKey = (key: string): string => `group:${key}`;

/** The key of the feed called `name`. */
export const feedKey = (name: string): string => `feed:${name}`;

/** The id of the status that `key` is for, or undefined if it is for something else. */
export const statusIdOf = (key: string): string | undefined =>
    key.startsWith(STATUS) ? key.slice(STATUS.length) : undefined;
