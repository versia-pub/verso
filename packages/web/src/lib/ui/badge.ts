/**
 * The text of an unread badge.
 * @module
 */

/** The most the badge counts. */
const MOST = 99;

/** What the badge shows for `count`, which is `"99+"` above 99. */
export const badgeText = (count: number): string => count > MOST ? `${MOST}+` : String(count);
