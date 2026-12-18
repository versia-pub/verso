/**
 * Every event a service can emit, so `emit` and subscribers are checked against the full list.
 * @module
 */
import type {
    AccountCreated,
    AccountDeleting,
    AccountMoved,
    AccountReceived,
    ProfileUpdated,
} from "./accounts/events.ts";
import type { EmojiDeleted } from "./emojis/events.ts";
import type { FollowEvent } from "./graph/events.ts";
import type {
    InteractionReceived,
    LikeEvent,
    ReactionEvent,
    ShareEvent,
} from "./interactions/events.ts";
import type { MediaProcessed } from "./media/events.ts";
import type { NoteDeleted, NoteEdited, NotePosted, NoteReceived } from "./notes/events.ts";
import type { NotificationCreated } from "./notifications/events.ts";
import type { PollEnded, PollUpdated, PollVoted } from "./polls/events.ts";
import type { ReportFiled, ReportForwarded } from "./reports/events.ts";

export type VersoEvent =
    | AccountCreated
    | AccountReceived
    | ProfileUpdated
    | AccountDeleting
    | AccountMoved
    | EmojiDeleted
    | FollowEvent
    | LikeEvent
    | ShareEvent
    | ReactionEvent
    | InteractionReceived
    | MediaProcessed
    | NotePosted
    | NoteEdited
    | NoteDeleted
    | NoteReceived
    | NotificationCreated
    | PollEnded
    | PollVoted
    | PollUpdated
    | ReportFiled
    | ReportForwarded;
