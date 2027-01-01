/**
 * Keeping the scroll position of the pages in the nav, so coming back to one by a link finds it again.
 * @module
 */
import { currentEntry, navEntries, type NavEntry, type NavPlace, youEntry } from "../routes/nav.ts";
import { hasModifier } from "../ui/modifiers.ts";

/**
 * The entries whose pages keep their scroll, with the profile of `acct` if signed in. The follow
 * lists load again each time, so theirs isn't kept.
 */
export const scrollEntries = (acct: string | undefined): readonly NavEntry[] => {
    const entries = navEntries.map((entry) => {
        // Not its search, or a new one would open where the last one was scrolled.
        if (entry.href === "/explore") return { ...entry, below: ["local", "federated"] };

        return entry.ownPagesBelow ? { ...entry, below: [] } : entry;
    });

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
 * the entry's own page, it does so only where the page `refreshes`, and never if `ownPagesBelow`.
 */
export const staysOnPage = (
    event: MouseEvent,
    entry: NavPlace,
    pathname: string,
    refreshes: boolean,
): boolean => {
    const onSubpage = refreshes && !entry.ownPagesBelow &&
        currentEntry([entry], pathname) !== undefined;

    return (entry.href === pathname || onSubpage) && event.button === 0 &&
        !hasModifier(event);
};
