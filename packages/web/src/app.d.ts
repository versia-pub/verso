import type { ViewerItem } from "./lib/ui/media-viewer/slide.ts";

declare global {
    namespace App {
        // deno-lint-ignore verso/prefer-type-aliases -- Kit merges its own declaration into this one.
        interface PageState {
            /** The media viewer, which is open while this is set. */
            media?: { items: ViewerItem[]; index: number };
        }
    }
}

export {};
