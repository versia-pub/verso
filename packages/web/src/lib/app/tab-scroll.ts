/**
 * Keeping the scroll position of the pages in the nav, so coming back to one by a link finds it again.
 * @module
 */
import { currentEntry, navEntries, type NavEntry, youEntry } from "../routes/nav.ts";

/**
 * The entries whose pages keep their scroll, with the profile of `acct` if signed in. The follow
 * lists load again each time, so theirs isn't kept.
 */
export const scrollEntries = (acct: string | undefined): readonly NavEntry[] => {
    // Only Explore's timelines, or a new search would open where the last one was scrolled.
    const entries = navEntries.map((entry) =>
        entry.href === "/explore" ? { ...entry, below: ["local", "federated"] } : entry
    );

    return acct === undefined
        ? entries
        : [...entries, { ...youEntry(acct), below: ["with_replies", "media"] }];
};

/** How a navigation started, as Kit names it. */
export type NavigationKind = "enter" | "form" | "leave" | "link" | "goto" | "popstate";

const positions = new WeakMap<object, Map<string, number>>();

/** Keeps `y` as where `path` was scrolled to, with `store`. */
export const rememberScroll = (store: object, path: string, y: number): void => {
    const kept = positions.get(store) ?? new Map<string, number>();
    positions.set(store, kept);

    kept.set(path, y);
};

/** Where `path` was scrolled to when it was left, with `store`. */
export const recalledScroll = (store: object, path: string): number | undefined =>
    positions.get(store)?.get(path);

/** Whether the page at `pathname` is in the nav, so its scroll is kept. */
export const keepsScroll = (entries: readonly NavEntry[], pathname: string): boolean =>
    currentEntry(entries, pathname) !== undefined;

/** Whether arriving at `to` from `from` by `type` should put the page back where it was. */
export const restoresScroll = (
    entries: readonly NavEntry[],
    type: NavigationKind,
    from: string | undefined,
    to: string,
): boolean =>
    (type === "link" || type === "goto") && from !== undefined && from !== to &&
    keepsScroll(entries, to);

/**
 * Whether clicking the link of `entry` on `pathname` acts on the page instead of navigating. Below
 * the entry's own page, it does so only where the page `refreshes`.
 */
export const staysOnPage = (
    event: MouseEvent,
    entry: NavEntry,
    pathname: string,
    refreshes: boolean,
): boolean =>
    (entry.href === pathname || (refreshes && currentEntry([entry], pathname) !== undefined)) &&
    event.button === 0 &&
    !(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey);
