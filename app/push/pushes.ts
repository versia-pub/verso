/**
 * Pushing users' notifications to the browsers and apps that subscribed to them, with Web Push.
 * There is one job per subscription, encrypted for it and signed as this instance.
 * @see https://docs.joinmastodon.org/methods/push/
 * @see https://www.rfc-editor.org/rfc/rfc8030
 * @module
 */
import type { Notification } from "@versia/client-api";
import { z } from "zod";
import { isFollowing } from "../graph/follows.ts";
import { defineQueue } from "../jobs/define_queue.ts";
import { enqueueAll } from "../jobs/job_queries.ts";
import { PermanentFailure } from "../jobs/worker.ts";
import type { Context, DomainEvent } from "../kernel/context.ts";
import { textOfHtml } from "../kernel/html.ts";
import { timeoutSignal, userAgent } from "../kernel/transport.ts";
import { isNotificationCreated, type NotificationCreated } from "../notifications/events.ts";
import { shownNotification } from "../notifications/render.ts";
import { isNotificationType, type NotificationType } from "../notifications/tables.ts";
import { encryptLegacyPush, encryptPush, randomSender, senderKey } from "./encryption.ts";
import {
    deleteSubscriptionById,
    findSubscriptionById,
    type PushSubscriptionRow,
    subscriptionsOf,
} from "./subscription_queries.ts";
import { unsubscribeUrl } from "./unsubscribe.ts";
import { vapidAuthorization, vapidJwt } from "./vapid.ts";

/** The payload of a push job: what to push, and where. */
export const PushJob = z.object({ subscriptionId: z.string(), notificationId: z.string() });
export type PushJob = z.output<typeof PushJob>;

/** The queue that sends notifications to users' push services. */
export const pushQueue = defineQueue({
    name: "push",
    payload: PushJob,
    // By the push service's host.
    concurrency: 8,
    perGroup: 2,
    handler: (ctx, payload) => pushNotification(ctx, payload),
});

/** Mastodon's value for how long push services keep a push for an offline device: two days. */
const ttlSeconds = 2 * 24 * 60 * 60;

/** Mastodon's number of tries. A push is stale soon after, so there are only a few. */
const maxAttempts = 5;

/** Whether `subscription` asks for `created`, by its type and by whom it is from. */
const wants = async (
    ctx: Context,
    subscription: PushSubscriptionRow,
    created: NotificationCreated,
) => {
    if (!subscription.alerts.includes(created.notificationType)) return false;

    switch (subscription.policy) {
        case "all":
            return true;
        case "followed":
            return await isFollowing(ctx, created.accountId, created.fromId);
        case "follower":
            return await isFollowing(ctx, created.fromId, created.accountId);
        case "none":
            return false;
    }
};

/** Queues a push of each new notification to each of its user's subscriptions that ask for it. */
export const queuePushes = async (ctx: Context, event: DomainEvent): Promise<void> => {
    if (!isNotificationCreated(event)) return;

    const jobs = [];

    for (const subscription of await subscriptionsOf(ctx, event.accountId)) {
        if (!await wants(ctx, subscription, event)) continue;

        const payload: PushJob = {
            subscriptionId: subscription.id,
            notificationId: event.notificationId,
        };
        // So a push service that hangs holds only its own pushes up.
        const group = new URL(subscription.endpoint).host;
        jobs.push(pushQueue.job(payload, { group, maxAttempts }));
    }

    await enqueueAll(ctx, jobs);
};

/** Each type's title, in Mastodon's English wording. */
const titles: Record<NotificationType, (name: string) => string> = {
    mention: (name) => `You were mentioned by ${name}`,
    status: (name) => `${name} just posted`,
    reblog: (name) => `${name} boosted your post`,
    follow: (name) => `${name} followed you`,
    follow_request: (name) => `${name} has requested to follow you`,
    favourite: (name) => `${name} favorited your post`,
    update: (name) => `${name} edited a post`,
    quote: (name) => `${name} quoted your post`,
    quoted_update: (name) => `${name} edited a post you have quoted`,
    reaction: (name) => `${name} reacted to your post`,
    poll: (name) => `A poll by ${name} has ended`,
    "admin.report": (name) => `${name} submitted a report`,
};

/** Mastodon's limit on how long a push's body may be, in characters. */
const bodyLength = 140;

/** `text` cut to at most `bodyLength` characters, as Rails' `truncate` does. */
const truncate = (text: string) => {
    const characters = Array.from(text);

    return characters.length <= bodyLength
        ? text
        : `${characters.slice(0, bodyLength - 3).join("")}...`;
};

/**
 * What a push says, so clients can show it, or fetch the notification with the token: its title
 * and body in English, since Verso has no other languages yet.
 */
const pushOf = (
    subscription: PushSubscriptionRow,
    notification: Notification,
    type: NotificationType,
) => {
    const { account, status } = notification;
    // A content warning is text already; the rest is HTML.
    const text = status?.spoiler_text || textOfHtml(status?.content || account.note);

    return {
        access_token: subscription.access_token,
        preferred_locale: "en",
        notification_id: notification.id,
        notification_type: notification.type,
        icon: account.avatar_static,
        title: titles[type](account.display_name || account.username),
        body: truncate(text.replaceAll(/\s+/g, " ").trim()),
    };
};

const base64url = (bytes: Uint8Array) =>
    bytes.toBase64({ alphabet: "base64url", omitPadding: true });

/**
 * The headers that say how `plaintext` is encrypted and signed for `subscription`, and the
 * encrypted body. Standard subscriptions get RFC 8291 and RFC 8292, and others get the drafts
 * Mastodon used before.
 * @see https://docs.joinmastodon.org/methods/push/#create
 */
const encoded = async (
    ctx: Context,
    subscription: PushSubscriptionRow,
    plaintext: Uint8Array,
): Promise<{ headers: Record<string, string>; body: Uint8Array<ArrayBuffer> }> => {
    const keys = {
        p256dh: Uint8Array.fromBase64(subscription.p256dh, { alphabet: "base64url" }),
        auth: Uint8Array.fromBase64(subscription.auth, { alphabet: "base64url" }),
    };
    const sender = await randomSender();
    const key = await ctx.federation.vapidKey(ctx);
    const jwt = await vapidJwt(key, subscription.endpoint, ctx.urls.origin, ctx.clock.now());

    if (subscription.standard) {
        return {
            headers: {
                authorization: vapidAuthorization(jwt, key),
                "content-encoding": "aes128gcm",
            },
            body: await encryptPush(plaintext, keys, sender),
        };
    }

    return {
        headers: {
            authorization: `WebPush ${jwt}`,
            "content-encoding": "aesgcm",
            encryption: `salt=${base64url(sender.salt)}`,
            "crypto-key": `dh=${base64url(await senderKey(sender))};p256ecdsa=${
                base64url(key.publicKey)
            }`,
        },
        body: await encryptLegacyPush(plaintext, keys, sender),
    };
};

/**
 * Pushes a notification to a subscription, unless either has gone, its user is suspended, or they
 * aren't shown it, like one from an account they have muted since. A subscription its push service
 * says has gone is deleted. A push service that takes too long isn't tried again.
 */
const pushNotification = async (ctx: Context, payload: PushJob): Promise<void> => {
    const subscription = await findSubscriptionById(ctx, payload.subscriptionId);
    if (!subscription) return;

    const notification = await shownNotification(
        ctx,
        subscription.account_id,
        payload.notificationId,
    );
    // Verso renders only its own types of notification, which are among Mastodon's.
    if (!notification || !isNotificationType(notification.type)) return;

    const push = pushOf(subscription, notification, notification.type);
    const { headers, body } = await encoded(
        ctx,
        subscription,
        new TextEncoder().encode(JSON.stringify(push)),
    );
    const request = new Request(subscription.endpoint, {
        method: "POST",
        headers: {
            ...headers,
            "unsubscribe-url": await unsubscribeUrl(ctx, subscription.id, ttlSeconds),
            "user-agent": userAgent(ctx.urls.origin),
            "content-type": "application/octet-stream",
            ttl: String(ttlSeconds),
            urgency: "normal",
        },
        body,
        signal: timeoutSignal(ctx.settings.pushTimeoutMs, ctx.signal),
    });

    let response;
    try {
        response = await ctx.webTransport(request);
    } catch (error) {
        if (error instanceof DOMException && error.name === "TimeoutError") {
            throw new PermanentFailure(
                `The push service took over ${ctx.settings.pushTimeoutMs} ms`,
            );
        }

        throw error;
    }
    await response.body?.cancel();

    if (response.ok) return;
    if (response.status === 404 || response.status === 410) {
        return await deleteSubscriptionById(ctx, subscription.id);
    }
    if (
        response.status >= 400 && response.status <= 499 && response.status !== 408 &&
        response.status !== 429
    ) {
        throw new PermanentFailure(`The push service refused the push (${response.status})`);
    }

    throw new Error(`The push service answered ${response.status}`);
};
