/** Registers the service worker, which lets the app open without a connection. */
export const registerServiceWorker = (): void => {
    // A refusal, as with blocked storage, costs only the start without a connection.
    navigator.serviceWorker?.register("/service-worker.js").catch(() => undefined);
};
