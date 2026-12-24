/**
 * What a post's ⋯ menu holds for a viewer.
 * @module
 */
import { can } from "../../access/mod.ts";
import type { CredentialAccount, Relationship, Status } from "../../api/mod.ts";
import { originalUrl } from "../../ui/original.ts";
import { postPath } from "../../ui/status/post-path.ts";
import { textWithLines } from "../../ui/status/plain-text.ts";
import { type ListsChoice, type MenuChoice, profileMenu } from "../profile/profile-menu.ts";
import { type RelationButton, relationButton } from "../profile/relation.ts";

/** Who the menu is for. */
export type MenuViewer = {
    /** The signed-in account's id, once it is checked. Undefined for a visitor. */
    readonly id: string | undefined;
    readonly account: Pick<CredentialAccount, "permissions"> | undefined;
};

/** What an item does. */
export type ItemId =
    | "follow"
    | "lists"
    | "link"
    | "originalLink"
    | "original"
    | "text"
    | "response"
    | "conversation"
    | "pin"
    | "mute"
    | "block"
    | "report"
    | "edit"
    | "redraft"
    | "delete";

/** An item in the menu. */
export type MenuEntry = {
    readonly id: ItemId;
    /** The words on it. An ellipsis marks one that asks first. */
    readonly label: string;
    readonly disabled?: boolean;
    readonly danger?: boolean;
    /** The page it links to. */
    readonly href?: string;
    /** Whether it opens a panel in the menu. */
    readonly asks?: boolean;
    /** Whether choosing it undoes something, which its icon shows. */
    readonly undoes?: boolean;
};

/** What a post's menu holds. */
export type StatusMenu = {
    /** The post it acts on, which is the one a boost shows. */
    readonly post: Status;
    /** The items, in groups that a separator divides. None is empty. */
    readonly groups: readonly (readonly MenuEntry[])[];
    /** What "Copy link" copies, the post's page on this server. */
    readonly link: string;
    /** What "Copy original link" copies, for a post from elsewhere. */
    readonly originalLink: string | undefined;
    /** What "Copy text" copies. */
    readonly text: string;
    /** What the items about someone else's post do. */
    readonly others: {
        readonly follow: RelationButton;
        readonly lists: ListsChoice;
        readonly mute: MenuChoice;
        readonly block: MenuChoice;
    } | undefined;
};

const STRANGER = {
    muting: false,
    blocking: false,
    following: false,
    followed_by: false,
    requested: false,
};

/** The items for `handle` as before any relationship, so they offer to mute and block. */
export const strangerMenu = (handle: string): ReturnType<typeof profileMenu> =>
    profileMenu(STRANGER, handle);

const othersOf = (
    relationship: Relationship | undefined,
    handle: string,
): NonNullable<StatusMenu["others"]> => {
    const items = profileMenu(relationship ?? STRANGER, handle);

    return {
        ...items,
        follow: relationButton(relationship ?? STRANGER, handle),
        // Without a relationship it isn't known that the viewer would have to follow first.
        lists: relationship === undefined
            ? { enabled: false, label: items.lists.label }
            : items.lists,
    };
};

const followEntry = (
    { action, label }: RelationButton,
    relationship: Relationship | undefined,
): MenuEntry => {
    const undoes = action === "unfollow";
    const undo = relationship?.requested ? "Cancel request" : "Unfollow";

    return {
        id: "follow",
        label: undoes ? undo : action === "follow" ? label : "Follow",
        // Off until it is known which way it goes, and while blocking, which following can't undo.
        disabled: relationship === undefined || action === "unblock",
        undoes,
    };
};

/**
 * The menu of `status`. Without a `relationship` with its author, following and lists are off,
 * and so are mute and block until fetching it has `failed`.
 */
export const statusMenu = (
    status: Status,
    viewer: MenuViewer,
    relationship: Relationship | undefined,
    origin: string,
    failed = false,
): StatusMenu => {
    const post = status.reblog ?? status;
    const signedIn = viewer.id !== undefined;
    const own = viewer.id === post.account.id;
    const others = !signedIn || own ? undefined : othersOf(relationship, `@${post.account.acct}`);
    const originalLink = originalUrl(post.url ?? post.uri, origin);
    const original = originalUrl(post.url, origin);
    const text = [post.spoiler_text, textWithLines(post.content)].filter(Boolean).join("\n\n");

    const about: MenuEntry[] = [];
    const removal: MenuEntry[] = [];
    if (others !== undefined) {
        const { follow, lists, mute, block } = others;
        // As on a profile, a suspended account has no follow button.
        if (!post.account.suspended) about.push(followEntry(follow, relationship));
        about.push({ id: "lists", label: lists.label, disabled: !lists.enabled });
        // Off while it is being fetched, so neither turns into its opposite under the pointer.
        const disabled = relationship === undefined && !failed;
        removal.push(
            { id: "mute", label: mute.label, asks: mute.action === "mute", disabled },
            {
                id: "block",
                label: block.label,
                asks: block.action === "block",
                disabled,
                danger: true,
            },
        );
        if (can("owner:report", viewer.account, [])) {
            removal.push({ id: "report", label: "Report post…", danger: true });
        }
    }

    const editing: MenuEntry[] = own ? [{ id: "edit", label: "Edit" }] : [];
    const copies: MenuEntry[] = [{ id: "link", label: "Copy link" }];
    if (originalLink !== undefined) {
        copies.push({ id: "originalLink", label: "Copy original link" });
    }
    if (original !== undefined) {
        copies.push({ id: "original", label: "Open original", href: original });
    }
    if (text !== "") copies.push({ id: "text", label: "Copy text" });
    copies.push({ id: "response", label: "Copy API response" });

    const mine: MenuEntry[] = [];
    if (signedIn) {
        const muted = post.muted === true;
        mine.push({
            id: "conversation",
            label: muted ? "Unmute conversation" : "Mute conversation",
            undoes: muted,
        });
    }
    if (own) {
        if (post.pinned !== undefined) {
            mine.push({
                id: "pin",
                label: post.pinned ? "Unpin from profile" : "Pin to profile",
                undoes: post.pinned,
            });
        }
        removal.push(
            { id: "redraft", label: "Delete and redraft…", asks: true, danger: true },
            { id: "delete", label: "Delete…", asks: true, danger: true },
        );
    }

    return {
        post,
        groups: [editing, about, copies, mine, removal].filter((group) => group.length > 0),
        link: `${origin}${postPath(post)}`,
        originalLink,
        text,
        others,
    };
};
