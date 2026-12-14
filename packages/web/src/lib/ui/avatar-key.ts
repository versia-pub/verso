/**
 * The key of an account's avatar on the page, from an account's `acct` or the `acct` parameter of
 * a route, which a view transition matches between pages.
 */
export const avatarKey = (acct: string): string => acct.replace(/^@/, "").toLowerCase();
