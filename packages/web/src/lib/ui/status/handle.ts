/**
 * An account's handle as people write it.
 * @module
 */

/** `acct` as the username and the domain, which is `domain` for a local account. */
export const splitAcct = (acct: string, domain: string): { user: string; domain: string } => {
    const at = acct.indexOf("@");

    return at === -1
        ? { user: acct, domain }
        : { user: acct.slice(0, at), domain: acct.slice(at + 1) };
};

/** `acct` as `@user@domain`, with `domain` for a local account, which `acct` has no domain for. */
export const handleOf = (acct: string, domain: string): string => {
    const parts = splitAcct(acct, domain);

    return `@${parts.user}@${parts.domain}`;
};
