/**
 * The sections of the settings, and which of them a viewer sees.
 * @module
 */
import type { CredentialAccount } from "../api/mod.ts";
import { can } from "../access/mod.ts";

/** The icon a section is drawn with. */
export type SettingsIcon = "palette" | "shield";

/** The part of the settings menu a section is listed under. */
export type SettingsGroup = "you" | "account" | "instance";

/** A page of settings, or a link to another page that belongs among them. */
export type SettingsSection = {
    /** The last segment of its address, `/settings/<id>`. */
    readonly id: string;
    readonly label: string;
    readonly icon: SettingsIcon;
    readonly group: SettingsGroup;
    /** Needed to see the section; signed-out visitors have the instance's anonymous permissions. */
    readonly permission?: string;
    /** Where it goes when it is a page of its own, not a card on the settings page. */
    readonly href?: string;
};

/** The groups in the order they're shown. The first needs no heading. */
export const settingsGroups: readonly { readonly id: SettingsGroup; readonly label?: string }[] = [
    { id: "you" },
    { id: "account", label: "Account" },
    { id: "instance", label: "Instance" },
];

/** Every section, in the order they're shown. A new section is added here. */
export const settingsSections = [
    {
        id: "appearance",
        label: "Appearance",
        icon: "palette",
        group: "you",
    },
    {
        id: "reports",
        label: "Reports",
        icon: "shield",
        group: "instance",
        permission: "reports",
        href: "/moderation",
    },
] as const satisfies readonly SettingsSection[];

/** The id of a section that is a card on the settings page, which each needs content for. */
export type CardSectionId = Exclude<
    (typeof settingsSections)[number],
    { readonly href: string }
>["id"];

/** A section that is a card on the settings page. */
export type CardSection = SettingsSection & { readonly id: CardSectionId };

/** The sections the viewer may see, in order; see `visibleEntries` for `anonymous`. */
export const visibleSections = (
    sections: readonly SettingsSection[],
    account: Pick<CredentialAccount, "permissions"> | undefined,
    anonymous: readonly string[],
): SettingsSection[] =>
    sections.filter(({ permission }) =>
        permission === undefined || can(permission, account, anonymous)
    );

/** The sections of the table that are cards on the settings page, in order. */
export const cardSections = (sections: readonly SettingsSection[]): CardSection[] =>
    sections.filter((section): section is CardSection => section.href === undefined);

/** The section called `id` that is a card on the settings page, not a link elsewhere. */
export const sectionById = (
    sections: readonly SettingsSection[],
    id: string,
): SettingsSection | undefined =>
    sections.find((section) => section.id === id && section.href === undefined);

/** `sections` by group, in the order of `settingsGroups`, leaving out groups with none. */
export const groupSections = (
    sections: readonly SettingsSection[],
): {
    readonly id: SettingsGroup;
    readonly label?: string;
    readonly sections: SettingsSection[];
}[] =>
    settingsGroups
        .map((group) => ({
            ...group,
            sections: sections.filter((section) => section.group === group.id),
        }))
        .filter((group) => group.sections.length > 0);

/** The id in `/settings/<id>`, or none for `/settings` and other paths. */
export const sectionIdOf = (pathname: string): string | undefined =>
    /^\/settings\/([^/]+)\/?$/.exec(pathname)?.[1];

/** What the phone's top bar says on a settings page: the section, with a way back, or Settings. */
export const settingsTopBar = (
    pathname: string,
): {
    readonly title: string;
    readonly back?: { readonly href: string; readonly label: string };
} => {
    const id = sectionIdOf(pathname);
    const section = id === undefined ? undefined : sectionById(settingsSections, id);

    return section === undefined
        ? { title: "Settings" }
        : { title: section.label, back: { href: "/settings", label: "Back to Settings" } };
};
