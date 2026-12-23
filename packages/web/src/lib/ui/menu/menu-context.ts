/**
 * What the parts of a menu share: which popover it is, where it sits, whether it is open and
 * what its content is.
 * @module
 */
import { getContext, setContext } from "svelte";
import type { Attachment } from "svelte/attachments";

/** What a menu's content is: a list of items, or a dialog that holds more than items. */
export type MenuRole = "menu" | "dialog";

/**
 * What a button needs to open a menu: spread it on the button. The attachment records the button
 * so the menu can return focus to it.
 */
export type MenuTriggerProps = {
    readonly popovertarget: string;
    readonly "aria-haspopup": MenuRole;
    readonly "aria-expanded": boolean;
    /** Names the button as the anchor the content is positioned against. */
    readonly style: string;
    readonly [attachment: symbol]: Attachment<HTMLElement>;
};

/** The state a `Menu` gives its trigger, content and items. */
export type MenuState = {
    /** The `id` of the content, which the trigger's `popovertarget` names. */
    readonly id: string;
    /** The `anchor-name` the content is positioned against. */
    readonly anchor: string;
    /** Whether it was last opened at a point, rather than by its button. */
    readonly atPoint: boolean;
    readonly role: MenuRole;
    /** The props that make a button open this menu. */
    readonly trigger: MenuTriggerProps;
    setOpen(open: boolean): void;
    /** Focuses the trigger, if it is on the page. */
    focusTrigger(): void;
};

const key = Symbol("menu");

/** Makes `menu` available to every component below the caller. */
export const setMenu = (menu: MenuState): void => {
    setContext(key, menu);
};

/** The menu a `Menu` provided, or `undefined` for an item outside one. */
export const findMenu = (): MenuState | undefined => getContext<MenuState | undefined>(key);

/** The menu a `Menu` provided. */
export const useMenu = (): MenuState => {
    const menu = findMenu();
    if (menu === undefined) throw new Error("A menu part needs a Menu around it");

    return menu;
};
