import { accountPruneQueue, accountPruneStartQueue } from "./accounts/pruning.ts";
import { announcementsQueue } from "./announcements/announcements.ts";
import { metadataRefreshQueue, metadataRefreshStartQueue } from "./instances/metadata_refresh.ts";
import { oauthCleanupQueue } from "./auth/flows.ts";
import { acceptHandler, acceptQueue } from "./graph/follows.ts";
import {
    moveImportHandler,
    moveImportQueue,
    moveSubscribersCleanupQueue,
} from "./graph/move_imports.ts";
import { moveHandler, moveQueue } from "./graph/moves.ts";
import {
    deliverQueue,
    deliveryBodiesCleanupQueue,
    fanOutDeadPayload,
    fanOutHandler,
    fanOutQueue,
} from "./federation/deliver.ts";
import { deliverDeadPayload, deliverHandler } from "./federation/deliver_worker.ts";
import { goneHandler, goneQueue } from "./federation/delete.ts";
import { inboxQueue } from "./federation/inbox.ts";
import { tombstonesCleanupQueue } from "./federation/tombstones.ts";
import { resanitiseQueue, resanitiseStartQueue } from "./federation/resanitising.ts";
import { undoneReactionsHandler, undoneReactionsQueue } from "./interactions/reactions.ts";
import { inboxDeadPayload, inboxHandler } from "./federation/inbox_worker.ts";
import { messageHandler, messageQueue } from "./federation/messaging.ts";
import { rateLimitsCleanupQueue } from "./http/rate_limit_cleanup.ts";
import { fileCleanupHandler, fileCleanupQueue, unusedMediaQueue } from "./media/cleanup.ts";
import { mediaHandler } from "./media/processing.ts";
import { mediaPruneQueue, mediaPruneStartQueue } from "./media/pruning.ts";
import { remoteMediaHandler, remoteMediaQueue } from "./media/remote_cache.ts";
import { accountDeletionHandler, accountDeletionQueue } from "./moderation/account_deletions.ts";
import { mediaQueue } from "./media/uploads.ts";
import { pruneQueue, pruneStartQueue } from "./notes/pruning.ts";
import { cardPruneQueue, cardPruneStartQueue } from "./previews/pruning.ts";
import { idempotencyKeysCleanupQueue } from "./notes/idempotency.ts";
import { backfillHandler, backfillQueue } from "./notes/backfill.ts";
import { totalsHandler, totalsQueue } from "./notes/totals.ts";
import { notifyHandler, notifyQueue } from "./notifications/notifications.ts";
import { endedPollsQueue } from "./polls/ending.ts";
import { pollRefreshHandler, pollRefreshQueue } from "./polls/refreshing.ts";
import { pollUpdateHandler, pollUpdatesQueue } from "./polls/updating.ts";
import { cardHandler, cardsQueue } from "./previews/cards.ts";
import { pushHandler, pushQueue } from "./push/pushes.ts";
import { registry } from "./registry.ts";
import { scheduledNotesQueue } from "./schedules/publishing.ts";
import { trendsQueue } from "./trends/refresh.ts";
import { jobsCleanupQueue } from "./jobs/cleanup.ts";
import type { NamedQueue } from "./jobs/define_queue.ts";
import type { Task } from "./jobs/scheduler.ts";
import type { Queue } from "./jobs/worker.ts";

/** Queues made with `defineQueue`. Those with `every` are also in `tasks`. */
const defined: readonly NamedQueue[] = [
    jobsCleanupQueue,
    deliveryBodiesCleanupQueue,
    tombstonesCleanupQueue,
    moveSubscribersCleanupQueue,
    oauthCleanupQueue,
    idempotencyKeysCleanupQueue,
    rateLimitsCleanupQueue,
    unusedMediaQueue,
    announcementsQueue,
    endedPollsQueue,
    scheduledNotesQueue,
    trendsQueue,
    resanitiseStartQueue,
    resanitiseQueue,
    metadataRefreshStartQueue,
    metadataRefreshQueue,
    pruneStartQueue,
    pruneQueue,
    accountPruneStartQueue,
    accountPruneQueue,
    cardPruneStartQueue,
    cardPruneQueue,
    mediaPruneStartQueue,
    mediaPruneQueue,
];

/** Every queue the worker runs, by name. Modules add theirs as they need them. */
export const queues: Record<string, Queue> = {
    [inboxQueue]: {
        handler: inboxHandler(registry),
        concurrency: 4,
        deadPayload: inboxDeadPayload,
    },
    [goneQueue]: { handler: goneHandler(registry), concurrency: 2 },
    // One at a time, so entities are queued for delivery in the order they were sent.
    [fanOutQueue]: { handler: fanOutHandler, concurrency: 1, deadPayload: fanOutDeadPayload },
    [deliverQueue]: {
        handler: deliverHandler,
        concurrency: 8,
        perGroup: 2,
        deadPayload: deliverDeadPayload,
    },
    [messageQueue]: { handler: messageHandler, concurrency: 2, perGroup: 1 },
    [acceptQueue]: { handler: acceptHandler, concurrency: 2 },
    [moveQueue]: { handler: moveHandler, concurrency: 2 },
    // By the instance of the account that moved, which each job fetches from.
    [moveImportQueue]: { handler: moveImportHandler, concurrency: 2, perGroup: 1 },
    [undoneReactionsQueue]: { handler: undoneReactionsHandler, concurrency: 2 },
    [notifyQueue]: { handler: notifyHandler, concurrency: 2 },
    [totalsQueue]: { handler: totalsHandler, concurrency: 4, perGroup: 2 },
    // By the instance of the status whose replies are fetched.
    [backfillQueue]: { handler: backfillHandler, concurrency: 2, perGroup: 1 },
    [pollUpdatesQueue]: { handler: pollUpdateHandler, concurrency: 2 },
    // By the poll's instance.
    [pollRefreshQueue]: { handler: pollRefreshHandler, concurrency: 4, perGroup: 2 },
    // Each job fetches a page and an image, and runs vips on the image.
    [cardsQueue]: { handler: cardHandler, concurrency: 2 },
    // By the push service's host.
    [pushQueue]: { handler: pushHandler, concurrency: 8, perGroup: 2 },
    // Each job runs vips a few times, a minute each at most, and uses memory while it does.
    [mediaQueue]: { handler: mediaHandler, concurrency: 2, leaseMs: 15 * 60_000 },
    // By the host the file is fetched from. Each job fetches a file, and runs vips on an image.
    [remoteMediaQueue]: {
        handler: remoteMediaHandler,
        concurrency: 4,
        perGroup: 1,
        leaseMs: 15 * 60_000,
    },
    [fileCleanupQueue]: { handler: fileCleanupHandler, concurrency: 2 },
    // Each job deletes all a user has, which takes a while for a busy one.
    [accountDeletionQueue]: {
        handler: accountDeletionHandler,
        concurrency: 1,
        leaseMs: 15 * 60_000,
    },
    ...Object.fromEntries(defined.map((queue) => [queue.name, queue])),
};

/** Recurring work the scheduler enqueues. */
export const tasks: readonly Task[] = defined.flatMap(({ name, every }) =>
    every === undefined ? [] : [{ queue: name, every }]
);
