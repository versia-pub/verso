/**
 * The only module that imports `@versia/client-api`, so the rest of the app depends on it here.
 * @module
 */
import { Client } from "@versia/client-api";

export {
    ApiError,
    createPkce,
    listTitleLimit,
    reportCommentLimit,
    shortcodePattern,
} from "@versia/client-api";
export type {
    Account,
    AccountMute,
    Client,
    Closed,
    CredentialAccount,
    CustomEmoji,
    GroupedNotificationsResults,
    Instance,
    Language,
    List,
    ListCreate,
    ListUpdate,
    MediaAttachment,
    Notification,
    NotificationGroup,
    NotificationType,
    PageQuery,
    PartialAccountWithAvatar,
    Poll,
    PreviewCard,
    Quote,
    Relationship,
    ReportCategory,
    ReportCreate,
    Rule,
    ScheduledStatus,
    ShallowQuote,
    Status,
    StatusCreate,
    StatusEdit,
    StatusMention,
    StatusReaction,
    StatusSource,
    StatusUpdate,
    Stream,
    StreamEvent,
    Subscription,
    Tag,
    Visibility,
} from "@versia/client-api";

/** What `createClient` takes besides the instance. */
export type ClientOptions = {
    /** The access token to make requests with, or none to make them signed out. */
    readonly token?: string;
    readonly fetch?: typeof globalThis.fetch;
};

/** A client for the instance at `origin`. */
export const createClient = (origin: string, options: ClientOptions = {}): Client =>
    new Client(origin, options);
