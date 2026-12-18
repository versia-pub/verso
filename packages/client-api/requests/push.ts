import { z } from "zod";
import { PushAlerts } from "../web_push_subscription.ts";
import { type Body, Flag } from "./fields.ts";

/** Bytes in URL-safe base64, or in base64, as some clients send them, padded or not. */
const Base64Bytes = (length: number, description: string) =>
    z.string()
        .transform((text) => text.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, ""))
        .refine((text) => {
            try {
                return Uint8Array.fromBase64(text, { alphabet: "base64url" }).length === length;
            } catch {
                return false;
            }
        }, `Must be ${length} bytes in URL-safe base64`)
        .meta({ description });

/** Which notifications to push, and whose: none unless asked for, and everyone's. */
const Data = z.object({
    alerts: z.object(
        Object.fromEntries(PushAlerts.keyof().options.map((name) => [name, Flag.optional()])),
    )
        .optional()
        .meta({ description: "Whether to push each type of notification, by its type." }),
    policy: z.enum(["all", "followed", "follower", "none"]).optional().meta({
        description: "Specify whether to receive push notifications from `all`, `followed`, " +
            "`follower`, or `none` users.",
    }),
}).optional();

/**
 * The body of a request that pushes the token's notifications to a browser, replacing where it
 * pushed them before.
 * @see https://docs.joinmastodon.org/methods/push/#create
 */
export const PushSubscriptionCreate = z.object({
    subscription: z.object({
        endpoint: z.url({ protocol: /^https$/ }).max(2048).meta({
            description: "The endpoint URL that is called when a notification event occurs.",
        }),
        keys: z.object({
            p256dh: Base64Bytes(
                65,
                "User agent public key. Base64 encoded string of " +
                    "a public key from a ECDH keypair using the `prime256v1` curve.",
            )
                // Its first byte, 4, is "B" in base64.
                .refine((key) => key.startsWith("B"), "Must be an uncompressed point"),
            auth: Base64Bytes(
                16,
                "Auth secret. Base64 encoded string of 16 bytes of " +
                    "random data.",
            ),
        }),
        /** Standard webpush is the `aes128gcm` encoding, which browsers take. */
        standard: Flag.optional().meta({
            description: "Follow standardized webpush (RFC8030+RFC8291+RFC8292) ? " +
                "Else follow legacy webpush (unpublished version, 4th draft of RFC8291 " +
                "and 1st draft of RFC8292). Defaults to false.",
        }),
    }),
    data: Data,
});
export type PushSubscriptionCreate = Body<typeof PushSubscriptionCreate>;

/**
 * The body of a request that changes which notifications are pushed. What is omitted is reset.
 * @see https://docs.joinmastodon.org/methods/push/#update
 */
export const PushSubscriptionUpdate = z.object({ data: Data });
export type PushSubscriptionUpdate = Body<typeof PushSubscriptionUpdate>;
