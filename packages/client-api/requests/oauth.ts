/**
 * Request bodies and scopes for registering apps and getting tokens.
 * @module
 */
import { z } from "zod";
import type { Body } from "./fields.ts";

/**
 * Every scope Mastodon defines. Apps can't register any others.
 * @see https://docs.joinmastodon.org/api/oauth-scopes/
 */
export const scopes = [
    "profile",
    "read",
    "read:accounts",
    "read:blocks",
    "read:bookmarks",
    "read:collections",
    "read:favourites",
    "read:filters",
    "read:follows",
    "read:lists",
    "read:mutes",
    "read:notifications",
    "read:search",
    "read:statuses",
    "write",
    "write:accounts",
    "write:blocks",
    "write:bookmarks",
    "write:collections",
    "write:conversations",
    "write:favourites",
    "write:filters",
    "write:follows",
    "write:lists",
    "write:media",
    "write:mutes",
    "write:notifications",
    "write:reports",
    "write:statuses",
    "follow",
    "push",
    "admin:read",
    "admin:read:accounts",
    "admin:read:canonical_email_blocks",
    "admin:read:domain_allows",
    "admin:read:domain_blocks",
    "admin:read:email_domain_blocks",
    "admin:read:ip_blocks",
    "admin:read:reports",
    "admin:write",
    "admin:write:accounts",
    "admin:write:canonical_email_blocks",
    "admin:write:domain_allows",
    "admin:write:domain_blocks",
    "admin:write:email_domain_blocks",
    "admin:write:ip_blocks",
    "admin:write:reports",
] as const;

export type Scope = typeof scopes[number];

/** A space-separated list of scopes, as clients send it, without repeats. It may be empty. */
export const ScopeList = z.string()
    .transform((text) => [...new Set(text.split(/\s+/).filter((scope) => scope !== ""))])
    .pipe(z.array(z.enum(scopes, { error: "Unknown scope" })));

const scriptSchemes = ["data:", "javascript:", "vbscript:"];

/**
 * An absolute URI with no fragment, like `https://app.example/callback`, `tusky://oauth` or
 * Mastodon's `urn:ietf:wg:oauth:2.0:oob`. No whitespace either, since `redirect_uri` joins them
 * with newlines.
 */
const RedirectUri = z.string().refine((text) => {
    const url = URL.parse(text);
    return url !== null && !/[\s#]/.test(text) && !scriptSchemes.includes(url.protocol);
}, "Must be an absolute URI without a fragment");

/**
 * Mastodon's parameters and limits. `token_endpoint_auth_method` is from RFC 7591, and only Verso
 * takes it: `none` registers a public client, which gets no secret and must use PKCE.
 * @see https://docs.joinmastodon.org/methods/apps/#create
 * @see https://www.rfc-editor.org/rfc/rfc7591#section-2
 */
export const AppCreate = z.object({
    client_name: z.string().trim().min(1).max(60),
    redirect_uris: z.union([z.string(), z.array(z.string())])
        .transform((uris) => [uris].flat())
        .pipe(z.array(RedirectUri).min(1))
        .refine((uris) => uris.join("\n").length <= 2000, "Too long"),
    scopes: ScopeList.optional()
        .transform((scopes) => scopes && scopes.length > 0 ? scopes : ["read" as const]),
    website: z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(2000)]).optional(),
    token_endpoint_auth_method: z.enum(["client_secret_basic", "client_secret_post", "none"])
        .optional(),
});
export type AppCreate = Body<typeof AppCreate>;

/**
 * What an app sends to get a token.
 * @see https://docs.joinmastodon.org/methods/oauth/#token
 */
export const TokenCreate = z.object({
    grant_type: z.string().optional(),
    client_id: z.string().optional(),
    client_secret: z.string().optional(),
    code: z.string().optional(),
    redirect_uri: z.string().optional(),
    code_verifier: z.string().optional(),
    scope: z.string().optional(),
});
export type TokenCreate = Body<typeof TokenCreate>;

/**
 * What an app sends to revoke a token.
 * @see https://docs.joinmastodon.org/methods/oauth/#revoke
 */
export const TokenRevoke = z.object({
    client_id: z.string().optional(),
    client_secret: z.string().optional(),
    token: z.string().optional(),
});
export type TokenRevoke = Body<typeof TokenRevoke>;
