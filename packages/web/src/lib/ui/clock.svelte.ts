/**
 * The time as the UI reads it: reading `clock.now` updates what read it every minute.
 * @module
 */
import { createSubscriber } from "svelte/reactivity";

/** How often the ages of statuses and notifications are updated, in milliseconds. */
const TICK = 60_000;

let time = new Date();

const track = createSubscriber((update) => {
    time = new Date();
    const timer = setInterval(() => {
        time = new Date();
        update();
    }, TICK);

    return () => clearInterval(timer);
});

/** The ambient clock. */
export const clock = {
    /** The time, as of the last tick while an effect reads it, and the current time otherwise. */
    get now(): Date {
        track();

        return $effect.tracking() ? time : new Date();
    },
};
