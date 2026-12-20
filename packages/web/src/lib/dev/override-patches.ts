/**
 * The states the debug menu can force on an account or a post, and what each one changes in it.
 * @module
 */
import type { Account, Status } from "../api/mod.ts";

export type AccountState =
    | "suspended"
    | "limited"
    | "moved"
    | "hide_collections"
    | "no_avatar"
    | "no_header"
    | "background_on"
    | "background_off"
    | "long_name"
    | "long_bio"
    | "long_fields";

export type StatusState = "deleted_parent" | "deleted_post" | "sensitive";

export type OverrideState = AccountState | StatusState;

/** A group of states that the menu shows together. */
export type StateGroup<State extends OverrideState> = {
    readonly id: string;
    readonly label: string;
    readonly states: readonly { readonly id: State; readonly label: string }[];
};

export const ACCOUNT_GROUPS: readonly StateGroup<AccountState>[] = [
    {
        id: "account-status",
        label: "Account status",
        states: [
            { id: "suspended", label: "Suspended" },
            { id: "limited", label: "Limited" },
            { id: "moved", label: "Moved" },
            { id: "hide_collections", label: "Hidden follows" },
        ],
    },
    {
        id: "account-media",
        label: "Account media",
        states: [
            { id: "no_avatar", label: "No avatar" },
            { id: "no_header", label: "No header" },
            { id: "background_on", label: "Background" },
            { id: "background_off", label: "No background" },
        ],
    },
    {
        id: "long-text",
        label: "Long text",
        states: [
            { id: "long_name", label: "Display name" },
            { id: "long_bio", label: "Bio" },
            { id: "long_fields", label: "Fields" },
        ],
    },
];

export const STATUS_GROUPS: readonly StateGroup<StatusState>[] = [
    {
        id: "thread",
        label: "Thread states",
        states: [
            { id: "deleted_parent", label: "Deleted parent" },
            { id: "deleted_post", label: "Deleted post" },
            { id: "sensitive", label: "Content warning" },
        ],
    },
];

/** The states that can't be on together, each paired with the one it replaces. */
export const EXCLUSIVE: Partial<Record<OverrideState, OverrideState>> = {
    background_on: "background_off",
    background_off: "background_on",
};

/** What a patch needs from outside the account it changes. */
export type PatchContext = {
    /** The viewer's own account, which a moved account points at. */
    readonly me: Account | undefined;
    /** The address of a background picture. */
    readonly background: () => string;
};

const LONG_NAME = "A display name that goes on and on and on, far past what any layout planned for";

const LONG_WORD = "Supercalifragilisticexpialidocious".repeat(4);

const LONG_BIO = [
    ...Array.from(
        { length: 6 },
        (_, i) =>
            `<p>Paragraph ${
                i + 1
            } of a bio that runs long. It keeps on talking about gardens, trains and small tools, ` +
            "so that it has to wrap over many lines and the profile has to cope with the height.</p>",
    ),
    `<p>${LONG_WORD}</p>`,
].join("");

const LONG_FIELDS = [
    {
        name: `A field name that is much longer than a name should be ${LONG_WORD}`,
        value: "<p>A field value that is just as long, so that it wraps over several lines in a " +
            `narrow column and has to be cut or wrapped somewhere. ${LONG_WORD}</p>`,
        verified_at: null,
    },
    { name: "Short", value: `<p>${LONG_WORD}</p>`, verified_at: null },
];

/** The picture the server draws for an account with no `name` of its own. */
const drawn = (account: Account, name: "avatar" | "header"): string =>
    new URL(`/accounts/${account.id}/${name}.png`, account.url).href;

const accountPatches: Record<AccountState, (account: Account, context: PatchContext) => Account> = {
    suspended: (account) => ({ ...account, suspended: true }),
    limited: (account) => ({ ...account, limited: true }),
    moved: (account, { me }) => (me === undefined ? account : { ...account, moved: me }),
    hide_collections: (account) => ({ ...account, hide_collections: true }),
    no_avatar: (account) => {
        const avatar = drawn(account, "avatar");

        return { ...account, avatar, avatar_static: avatar };
    },
    no_header: (account) => {
        const header = drawn(account, "header");

        return { ...account, header, header_static: header };
    },
    background_on: (account, { background }) => ({ ...account, background: background() }),
    background_off: (account) => ({ ...account, background: null }),
    long_name: (account) => ({ ...account, display_name: LONG_NAME }),
    long_bio: (account) => ({ ...account, note: LONG_BIO }),
    long_fields: (account) => ({ ...account, fields: LONG_FIELDS }),
};

/** `account` with each of `states` forced. Each one sets values outright, so a patch repeats safely. */
export const patchAccount = (
    account: Account,
    states: ReadonlySet<OverrideState>,
    context: PatchContext,
): Account =>
    ACCOUNT_GROUPS.flatMap((group) => group.states).reduce(
        (patched, { id }) => (states.has(id) ? accountPatches[id](patched, context) : patched),
        account,
    );

/** `status` with a content warning, if `states` has one. */
export const patchStatus = (status: Status, states: ReadonlySet<OverrideState>): Status =>
    states.has("sensitive")
        ? { ...status, spoiler_text: "Content warning from the debug menu", sensitive: true }
        : status;
