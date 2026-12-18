import { z } from "zod";

/** The body of a request that says which account the user moved from. */
export const PreviousAccountSet = z.object({ acct: z.string() });

/** The body of a request that moves the user to another account. */
export const AccountMove = z.object({ acct: z.string() });
