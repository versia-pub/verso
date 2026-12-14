/**
 * What the parts of a menu share: which popover it is, where it sits, whether it is open and
 * what its content is.
 * @module
 */
import { getContext, setContext } from "svelte";

/** What a menu's content is: a list of items, or a dialog that holds more than items. */
export type MenuRole = "menu" | "dialog";

/** The state a `Menu` gives its trigger, content and items. */
export type MenuState = {
    /** The `id` of the content, which the trigger's `popovertarget` names. */
    readonly id: string;
    /** The `anchor-name` the content is positioned against. */
    readonly anchor: string;
    readonly open: boolean;
    readonly role: MenuRole;
    setOpen(open: boolean): void;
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
