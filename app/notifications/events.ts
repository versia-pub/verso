/**
 * Events about notifications for the rest of Verso.
 * @module
 */
import type { NotificationType } from "./tables.ts";

/** A local user was notified of something. */
export type NotificationCreated = {
    readonly type: "notifications.created";
    readonly notificationId: string;
    /** The user notified. */
    readonly accountId: string;
    readonly notificationType: NotificationType;
    /** Who caused it. */
    readonly fromId: string;
};
