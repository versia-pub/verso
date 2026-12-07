/**
 * The connection as the UI reads it: whether it is open, and what went wrong.
 * @module
 */
import { type ConnectionState, Live, type LiveContext } from "./live.ts";

/** A `Live` whose state is reactive. */
export class LiveState {
    state = $state<ConnectionState>("connecting");
    /** The message of the last failure or refused subscription, until the next connect. */
    error = $state<string>();

    readonly live: Live;

    constructor(context: Omit<LiveContext, "onChange">) {
        this.live = new Live({
            ...context,
            onChange: (snapshot) => {
                this.state = snapshot.state;
                this.error = snapshot.error;
            },
        });
    }
}
