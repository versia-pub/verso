import type { MediaAttachment } from "./lib/api/mod.ts";

declare global {
    namespace App {
        // deno-lint-ignore verso/prefer-type-aliases -- Kit merges its own declaration into this one.
        interface PageState {
            /** The media viewer, which is open while this is set. */
            media?: { items: MediaAttachment[]; index: number };
        }
    }
}

export {};
