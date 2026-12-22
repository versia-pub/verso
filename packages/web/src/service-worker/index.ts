/**
 * The service worker, which lets the installed app open without a connection.
 * @module
 */
import { immutable } from "$app/manifest";
import { self } from "$app/service-worker";
import {
    answerFor,
    cacheName,
    fromNetwork,
    install,
    openFile,
    openPage,
    prune,
} from "./offline.ts";

const open = (): Promise<Cache> => caches.open(cacheName);

// Relative to the base, which is the root.
const files = immutable.map(({ path }) => `/${path}`);

self.addEventListener("install", (event) => {
    event.waitUntil(open().then((cache) => install(cache, files, fetch)));
});

self.addEventListener("activate", (event) => {
    event.waitUntil(Promise.all([
        open().then((cache) => prune(cache, files)),
        self.registration.navigationPreload?.enable(),
    ]));
});

self.addEventListener("fetch", (event) => {
    const { request } = event;
    const answer = answerFor(request, self.location.origin);
    if (answer === undefined) return;

    const network = (): Promise<Response> => fetch(request);
    const answers = {
        page: () => openPage(open, event.preloadResponse, network),
        network: () => fromNetwork(event.preloadResponse, network),
        file: () => openFile(open, request, fetch, (work) => event.waitUntil(work)),
    };
    event.respondWith(answers[answer]());
});
