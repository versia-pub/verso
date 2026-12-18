import { accountPruneQueue, accountPruneStartQueue } from "./accounts/pruning.ts";
import { announcementsQueue } from "./announcements/announcements.ts";
import { metadataRefreshQueue, metadataRefreshStartQueue } from "./instances/metadata_refresh.ts";
import { oauthCleanupQueue } from "./auth/flows.ts";
import { acceptQueue } from "./graph/follows.ts";
import { moveImportQueue, moveSubscribersCleanupQueue } from "./graph/move_imports.ts";
import { moveQueue } from "./graph/moves.ts";
import { deliverQueue, deliveryBodiesCleanupQueue, fanOutQueue } from "./federation/deliver.ts";
import { deliverDeadPayload, deliverHandler } from "./federation/deliver_worker.ts";
import { goneHandler, goneQueue } from "./federation/delete.ts";
import { inboxQueue } from "./federation/inbox.ts";
import { tombstonesCleanupQueue } from "./federation/tombstones.ts";
import { resanitiseQueue, resanitiseStartQueue } from "./federation/resanitising.ts";
import { undoneReactionsQueue } from "./interactions/reactions.ts";
import { inboxDeadPayload, inboxHandler } from "./federation/inbox_worker.ts";
import { messageQueue } from "./federation/messaging.ts";
import { rateLimitsCleanupQueue } from "./http/rate_limit_cleanup.ts";
import { fileCleanupQueue, unusedMediaQueue } from "./media/cleanup.ts";
import { mediaHandler } from "./media/processing.ts";
import { mediaPruneQueue, mediaPruneStartQueue } from "./media/pruning.ts";
import { remoteMediaQueue } from "./media/remote_cache.ts";
import { accountDeletionQueue } from "./moderation/account_deletions.ts";
import { mediaQueue } from "./media/uploads.ts";
import { pruneQueue, pruneStartQueue } from "./notes/pruning.ts";
import { cardPruneQueue, cardPruneStartQueue } from "./previews/pruning.ts";
import { idempotencyKeysCleanupQueue } from "./notes/idempotency.ts";
import { backfillQueue } from "./notes/backfill.ts";
import { totalsQueue } from "./notes/totals.ts";
import { endedPollsQueue } from "./polls/ending.ts";
import { pollRefreshQueue } from "./polls/refreshing.ts";
import { pollUpdatesQueue } from "./polls/updating.ts";
import { cardsQueue } from "./previews/cards.ts";
import { pushQueue } from "./push/pushes.ts";
import { registry } from "./registry.ts";
import { scheduledNotesQueue } from "./schedules/publishing.ts";
import { trendsQueue } from "./trends/refresh.ts";
import { notifyQueue } from "./notifications/notifications.ts";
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
    notifyQueue,
    fanOutQueue,
    messageQueue,
    acceptQueue,
    moveQueue,
    moveImportQueue,
    undoneReactionsQueue,
    totalsQueue,
    backfillQueue,
    pollUpdatesQueue,
    pollRefreshQueue,
    cardsQueue,
    pushQueue,
    remoteMediaQueue,
    fileCleanupQueue,
    accountDeletionQueue,
];

/** Every queue the worker runs, by name. Modules add theirs as they need them. */
export const queues: Record<string, Queue> = {
    [inboxQueue]: {
        handler: inboxHandler(registry),
        concurrency: 4,
        deadPayload: inboxDeadPayload,
    },
    [goneQueue]: { handler: goneHandler(registry), concurrency: 2 },
    [deliverQueue]: {
        handler: deliverHandler,
        concurrency: 8,
        perGroup: 2,
        deadPayload: deliverDeadPayload,
    },
    // Each job runs vips a few times, a minute each at most, and uses memory while it does.
    [mediaQueue]: { handler: mediaHandler, concurrency: 2, leaseMs: 15 * 60_000 },
    ...Object.fromEntries(defined.map((queue) => [queue.name, queue])),
};

/** Recurring work the scheduler enqueues. */
export const tasks: readonly Task[] = defined.flatMap(({ name, every }) =>
    every === undefined ? [] : [{ queue: name, every }]
);
