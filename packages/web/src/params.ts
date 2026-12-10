/**
 * The matchers for route parameters.
 * @module
 */
import { defineParams } from "@sveltejs/kit/params";

/** An account's address as the path of its page: `@alice` or `@bob@b.example`. */
const acct = (param: string): string | undefined =>
    /^@[^/@]+(@[^/@]+)?$/.test(param) ? param : undefined;

export const params = defineParams({ acct });
