import type { SessionContext } from "./context.ts";

/** The session as the browser keeps it: accounts in `localStorage`, a login in `sessionStorage`. */
export const browserContext = (): SessionContext => ({
    accounts: localStorage,
    pending: sessionStorage,
    origin: location.origin,
});
