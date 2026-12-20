/**
 * The matchers for route parameters.
 * @module
 */
import { defineParams } from "@sveltejs/kit/params";
import { sectionById, settingsSections } from "./lib/routes/settings.ts";

/** An account's address as the path of its page: `@alice` or `@bob@b.example`. */
const acct = (param: string): string | undefined =>
    /^@[^/@]+(@[^/@]+)?$/.test(param) ? param : undefined;

/** The id of a card on the settings page, so an unknown section is a page that isn't found. */
const section = (param: string): string | undefined =>
    sectionById(settingsSections, param) === undefined ? undefined : param;

export const params = defineParams({ acct, section });
