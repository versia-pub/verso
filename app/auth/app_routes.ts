import { AppCreate, Application, CredentialApplication } from "@versia/client-api";
import { defineRoute, type Route } from "../http/route.ts";
import { registerApp } from "./apps.ts";
import { getApp } from "./app_queries.ts";
import type { Context } from "../kernel/context.ts";
import { vapidPublicKey } from "../push/keys.ts";
import type { AppsTable } from "./tables.ts";

const applicationOf = async (ctx: Context, app: AppsTable): Promise<Application> => ({
    id: app.id,
    name: app.name,
    website: app.website,
    scopes: app.scopes,
    redirect_uris: app.redirect_uris,
    redirect_uri: app.redirect_uris.join("\n"),
    vapid_key: await vapidPublicKey(ctx),
});

const postApps = defineRoute({
    method: "POST",
    path: "/api/v1/apps",
    summary: "Create an application",
    description: "Create a new application to obtain OAuth2 credentials.",
    docs: "https://docs.joinmastodon.org/methods/apps/#create",
    body: AppCreate,
    responses: { 200: CredentialApplication },
    handler: async (ctx, { body }) => {
        const { app, clientSecret } = await registerApp(ctx, {
            name: body.client_name,
            website: body.website || null,
            redirectUris: body.redirect_uris,
            scopes: body.scopes,
            confidential: body.token_endpoint_auth_method !== "none",
        });

        return {
            status: 200,
            body: {
                ...await applicationOf(ctx, app),
                client_id: app.client_id,
                ...clientSecret === null
                    ? {}
                    : { client_secret: clientSecret, client_secret_expires_at: 0 as const },
            },
        };
    },
});

/**
 * Any valid token works, with no scope needed, like Mastodon 4.3 and later.
 * @see https://docs.joinmastodon.org/methods/apps/#verify_credentials
 */
const verifyAppCredentials = defineRoute({
    method: "GET",
    path: "/api/v1/apps/verify_credentials",
    summary: "Verify your app works",
    description: "Confirm that the app's OAuth2 credentials work.",
    docs: "https://docs.joinmastodon.org/methods/apps/#verify_credentials",
    auth: { require: "app" },
    responses: { 200: Application },
    handler: async (ctx, { viewer }) => ({
        status: 200,
        body: await applicationOf(ctx, await getApp(ctx, viewer.appId)),
    }),
});

/** Registering apps, and checking an app's token. */
export const appRoutes: readonly Route[] = [postApps, verifyAppCredentials];
