import type { Kysely } from "kysely";
import type { Migration } from "kysely/migration";
import { accountMediaTables, accountsTables } from "./baseline/accounts.ts";
import { announcementsTables } from "./baseline/announcements.ts";
import { authTables } from "./baseline/auth.ts";
import { conversationsTables } from "./baseline/conversations.ts";
import { emojisTables } from "./baseline/emojis.ts";
import { federationTables } from "./baseline/federation.ts";
import { filtersTables } from "./baseline/filters.ts";
import { graphTables } from "./baseline/graph.ts";
import { httpTables } from "./baseline/http.ts";
import { instancesTables } from "./baseline/instances.ts";
import { interactionsTables } from "./baseline/interactions.ts";
import { jobsTables } from "./baseline/jobs.ts";
import { listsTables } from "./baseline/lists.ts";
import { markersTables } from "./baseline/markers.ts";
import { mediaTables } from "./baseline/media.ts";
import { moderationTables } from "./baseline/moderation.ts";
import { notesTables } from "./baseline/notes.ts";
import { notificationsTables } from "./baseline/notifications.ts";
import { pollsTables } from "./baseline/polls.ts";
import { previewsTables } from "./baseline/previews.ts";
import { pushTables } from "./baseline/push.ts";
import { reportsTables } from "./baseline/reports.ts";
import { schedulesTables } from "./baseline/schedules.ts";
import { searchTables } from "./baseline/search.ts";
import { suggestionsTables } from "./baseline/suggestions.ts";
import { tagsTables } from "./baseline/tags.ts";
import { trendsTables } from "./baseline/trends.ts";

/**
 * Every table, by owner module, in an order where each table's foreign keys already exist. It
 * squashes migrations 0001 to 0116, so databases made before it must be created again.
 */
export const baseline: Migration = {
    up: async (db: Kysely<unknown>) => {
        await jobsTables(db);
        await instancesTables(db);
        await accountsTables(db);
        await authTables(db);
        await httpTables(db);
        await tagsTables(db);
        await notesTables(db);
        await schedulesTables(db);
        await mediaTables(db);
        // Accounts and media refer to each other, so the account parts that need media come after.
        await accountMediaTables(db);
        await graphTables(db);
        await emojisTables(db);
        await interactionsTables(db);
        await reportsTables(db);
        await notificationsTables(db);
        await markersTables(db);
        await pushTables(db);
        await searchTables(db);
        await listsTables(db);
        await filtersTables(db);
        await conversationsTables(db);
        await pollsTables(db);
        await announcementsTables(db);
        await previewsTables(db);
        await trendsTables(db);
        await suggestionsTables(db);
        await federationTables(db);
        await moderationTables(db);
    },
};
