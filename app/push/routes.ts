import {
    PushSubscriptionCreate,
    PushSubscriptionUpdate,
    WebPushSubscription,
} from "@versia/client-api";
import { z } from "zod";
import { NotFound } from "../kernel/errors.ts";
import { defineRoute, type Route } from "../http/route.ts";
import { bearerToken } from "../http/viewer.ts";
import { alertNames, renderSubscription } from "./render.ts";
import { unsubscribedId } from "./unsubscribe.ts";
import {
    deleteSubscription,
    deleteSubscriptionById,
    findSubscription,
    replaceSubscription,
    updateSubscription,
} from "./subscription_queries.ts";

const docs = "https://docs.joinmastodon.org/methods/push";

const auth = { require: "user", scope: "push", permission: "owner:notification" } as const;

/** The types `data` asks to push, and whose. */
const choices = (data: z.output<typeof PushSubscriptionUpdate>["data"]) => ({
    alerts: alertNames.filter((name) => data?.alerts?.[name] === true),
    policy: data?.policy ?? "all",
});

export const pushRoutes: readonly Route[] = [
    defineRoute({
        method: "POST",
        path: "/api/v1/push/subscription",
        summary: "Subscribe to push notifications",
        description: "Add a Web Push API subscription to receive notifications. Each access " +
            "token can have one push subscription. If you create a new subscription, the old " +
            "subscription is deleted.",
        docs: `${docs}/#create`,
        tags: ["push"],
        auth,
        headers: z.object({ authorization: z.string().optional() }),
        body: PushSubscriptionCreate,
        responses: { 200: WebPushSubscription },
        handler: async (ctx, { body, headers, viewer }) => {
            const token = bearerToken(headers.authorization);

            // Push routes take tokens only in the header, so a viewer always has one there.
            if (token === undefined) throw new Error("A viewer without a bearer token");

            const row = {
                id: ctx.ids(),
                token_id: viewer.tokenId,
                account_id: viewer.accountId,
                access_token: token,
                endpoint: body.subscription.endpoint,
                p256dh: body.subscription.keys.p256dh,
                auth: body.subscription.keys.auth,
                ...choices(body.data),
                standard: body.subscription.standard ?? false,
                created_at: ctx.clock.now(),
            };
            await ctx.transaction((tx) => replaceSubscription(tx, row));

            return { status: 200, body: await renderSubscription(ctx, row) };
        },
    }),
    defineRoute({
        method: "GET",
        path: "/api/v1/push/subscription",
        summary: "Get current subscription",
        description: "View the PushSubscription currently associated with this access token.",
        docs: `${docs}/#get`,
        tags: ["push"],
        auth,
        responses: { 200: WebPushSubscription },
        handler: async (ctx, { viewer }) => {
            const row = await findSubscription(ctx, viewer.tokenId);
            if (!row) throw new NotFound();

            return { status: 200, body: await renderSubscription(ctx, row) };
        },
    }),
    defineRoute({
        method: "PUT",
        path: "/api/v1/push/subscription",
        summary: "Change types of notifications",
        description: "Updates the current push subscription. Only the data part can be " +
            "updated. To change fundamentals, a new subscription must be created instead.",
        docs: `${docs}/#update`,
        tags: ["push"],
        auth,
        body: PushSubscriptionUpdate,
        responses: { 200: WebPushSubscription },
        handler: async (ctx, { body, viewer }) => {
            const { alerts, policy } = choices(body.data);
            const row = await updateSubscription(ctx, viewer.tokenId, alerts, policy);
            if (!row) throw new NotFound();

            return { status: 200, body: await renderSubscription(ctx, row) };
        },
    }),
    defineRoute({
        method: "DELETE",
        path: "/api/v1/push/subscription",
        summary: "Remove current subscription",
        description: "Removes the current Web Push API subscription.",
        docs: `${docs}/#delete`,
        tags: ["push"],
        auth,
        responses: { 200: z.object({}) },
        handler: async (ctx, { viewer }) => {
            await deleteSubscription(ctx, viewer.tokenId);

            return { status: 200, body: {} };
        },
    }),
    defineRoute({
        method: "DELETE",
        path: "/api/web/push_subscriptions/:token",
        summary: "Unsubscribe from a push",
        description: "Removes the subscription a push was sent to, by the link in its " +
            "`Unsubscribe-URL` header, which expires with the push. Answers the same whether " +
            "or not the link was valid.",
        params: z.object({ token: z.string() }),
        responses: { 200: z.object({}) },
        handler: async (ctx, { params }) => {
            const id = await unsubscribedId(ctx, params.token);
            if (id !== undefined) await deleteSubscriptionById(ctx, id);

            return { status: 200, body: {} };
        },
    }),
];
