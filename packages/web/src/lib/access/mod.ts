/**
 * What the viewer may do.
 * @module
 */
import type { CredentialAccount } from "../api/mod.ts";

/**
 * Whether the viewer may do `permission`: what their account may do when signed in, and what the
 * instance lets anyone do when not. The two aren't added together, as the server doesn't.
 */
export const can = (
    permission: string,
    account: Pick<CredentialAccount, "permissions"> | undefined,
    anonymous: readonly string[],
): boolean => (account?.permissions ?? anonymous).includes(permission);
