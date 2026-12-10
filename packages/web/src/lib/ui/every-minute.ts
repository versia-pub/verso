/** How often the ages of statuses and notifications are updated, in milliseconds. */
const TICK = 60_000;

/** Calls `tick` with the time every minute, until the returned function is called. */
export const everyMinute = (tick: (now: Date) => void): () => void => {
    const timer = setInterval(() => tick(new Date()), TICK);

    return () => clearInterval(timer);
};
