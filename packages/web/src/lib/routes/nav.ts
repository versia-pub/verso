/**
 * The entries of the app's navigation, and which of them a viewer sees.
 * @module
 */
import type { CredentialAccount } from "../api/mod.ts";
import { can } from "../access/mod.ts";

/** The icon an entry is drawn with. */
export type NavIcon = "home" | "bell" | "compass" | "list" | "bookmark" | "settings" | "user";

/** A place in the app's navigation. */
export type NavEntry = {
    readonly href: string;
    readonly label: string;
    readonly icon: NavIcon;
    /** Needed to see the entry; signed-out visitors have the instance's anonymous permissions. */
    readonly permission?: string;
    /** Shown only to a signed-in viewer. */
    readonly signedIn?: boolean;
    /** Where it goes on phones: the bottom tab bar or the avatar menu. */
    readonly phone: "tab" | "menu";
    /** The pages below `href` that it is current on; all of them when left out. */
    readonly below?: readonly string[];
    /** Whether each page below is its own place: the link leaves it, and its scroll isn't kept. */
    readonly ownPagesBelow?: boolean;
};

/** What of an entry says which pages it is current on. */
export type NavPlace = Pick<NavEntry, "href" | "below" | "ownPagesBelow">;

/** Every entry, in the order they're shown. */
export const navEntries: readonly NavEntry[] = [
    { href: "/", label: "Home", icon: "home", signedIn: true, phone: "tab" },
    {
        href: "/explore",
        label: "Explore",
        icon: "compass",
        permission: "read:note",
        phone: "tab",
    },
    {
        href: "/notifications",
        label: "Notifications",
        icon: "bell",
        permission: "owner:notification",
        phone: "tab",
    },
    {
        href: "/bookmarks",
        label: "Bookmarks",
        icon: "bookmark",
        permission: "owner:bookmark",
        phone: "menu",
    },
    {
        href: "/lists",
        label: "Lists",
        icon: "list",
        permission: "owner:list",
        phone: "menu",
        ownPagesBelow: true,
    },
    { href: "/settings", label: "Settings", icon: "settings", signedIn: true, phone: "menu" },
];

/** The viewer's own profile, a tab on phones. A post below it isn't part of the profile. */
export const youEntry = (acct: string): NavEntry => ({
    href: `/@${acct}`,
    label: "You",
    icon: "user",
    phone: "tab",
    below: ["with_replies", "media", "followers", "following"],
});

/**
 * The entries the viewer may see, in order. `anonymous` is what the instance lets anyone do, and
 * `signedIn` is whether an account is stored, even if `account` isn't checked yet.
 */
export const visibleEntries = <
    E extends { readonly signedIn?: boolean; readonly permission?: string },
>(
    entries: readonly E[],
    account: Pick<CredentialAccount, "permissions"> | undefined,
    anonymous: readonly string[],
    signedIn: boolean = account !== undefined,
): E[] =>
    entries.filter((entry) =>
        (entry.signedIn !== true || signedIn) &&
        (entry.permission === undefined || can(entry.permission, account, anonymous))
    );

/** The entry `pathname` is on: its own page or one below it. `/` matches only itself. */
export const currentEntry = <E extends NavPlace>(
    entries: readonly E[],
    pathname: string,
): E | undefined =>
    entries.find(({ href, below }) =>
        pathname === href ||
        (href !== "/" && pathname.startsWith(`${href}/`) &&
            (below === undefined || below.includes(pathname.slice(href.length + 1))))
    );
