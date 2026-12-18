import { NotificationPolicy, NotificationPolicyUpdate } from "@versia/client-api";
import { defineRoute, type Route } from "../http/route.ts";
import type { Context } from "../kernel/context.ts";
import { policiesOf, requestSummaryOf, savePolicy } from "./policy_queries.ts";

/** `accountId`'s policy, with how many requests they have. */
const renderPolicy = async (ctx: Context, accountId: string): Promise<NotificationPolicy> => {
    const policy = (await policiesOf(ctx, [accountId])).get(accountId);
    if (policy === undefined) throw new Error("Every user has a policy");

    const summary = await requestSummaryOf(ctx, accountId);

    return {
        ...policy,
        summary: {
            pending_requests_count: summary.requests,
            pending_notifications_count: summary.notifications,
        },
    };
};

const docs = "https://docs.joinmastodon.org/methods/notifications";

export const notificationPolicyRoutes: readonly Route[] = [
    defineRoute({
        method: "GET",
        path: "/api/v2/notifications/policy",
        summary: "Get the filtering policy for notifications",
        description: "Notifications filtering policy for the user.",
        docs: `${docs}/#get-policy`,
        tags: ["notifications"],
        auth: { require: "user", scope: "read:notifications", permission: "owner:notification" },
        responses: { 200: NotificationPolicy },
        handler: async (ctx, { viewer }) => ({
            status: 200,
            body: await renderPolicy(ctx, viewer.accountId),
        }),
    }),
    defineRoute({
        method: "PATCH",
        path: "/api/v2/notifications/policy",
        summary: "Update the filtering policy for notifications",
        description: "Update the user's notifications filtering policy.",
        docs: `${docs}/#update-the-filtering-policy-for-notifications`,
        tags: ["notifications"],
        auth: { require: "user", scope: "write:notifications", permission: "owner:notification" },
        body: NotificationPolicyUpdate,
        responses: { 200: NotificationPolicy },
        handler: async (ctx, { viewer, body }) => {
            await ctx.transaction(async (tx) => {
                const policy = (await policiesOf(tx, [viewer.accountId])).get(viewer.accountId);
                if (policy === undefined) throw new Error("Every user has a policy");

                const changes = Object.fromEntries(
                    Object.entries(body).filter(([, action]) => action !== undefined),
                );
                await savePolicy(tx, viewer.accountId, { ...policy, ...changes });
            });

            return { status: 200, body: await renderPolicy(ctx, viewer.accountId) };
        },
    }),
];
