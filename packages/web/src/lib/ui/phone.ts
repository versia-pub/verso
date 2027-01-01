/**
 * Telling the phone layout apart from the wider one.
 * @module
 */

/** The media query for the phone layout, where menus and the emoji picker are bottom sheets. */
export const PHONE = "(width < 43.75em)";

/** Whether the page is in the phone layout now. */
export const isPhone = (): boolean => matchMedia(PHONE).matches;
