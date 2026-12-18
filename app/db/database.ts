import { getLogger } from "@logtape/logtape";
import { type Dialect, Kysely, PostgresDialect, sql } from "kysely";
import { DatabaseSync } from "node:sqlite";
import pg from "pg";
import type {
    AccountDecorationsTable,
    AccountRolesTable,
    AccountsTable,
    IdentitiesTable,
    RolesTable,
    WebPreferencesTable,
} from "../accounts/tables.ts";
import type {
    AnnouncementDismissalsTable,
    AnnouncementReactionsTable,
    AnnouncementsTable,
} from "../announcements/tables.ts";
import type { AccessTokensTable, AppsTable, OAuthFlowsTable } from "../auth/tables.ts";
import type { AccountEmojisTable, EmojisTable, NoteEmojisTable } from "../emojis/tables.ts";
import type {
    AccountDomainBlocksTable,
    AccountNotesTable,
    BlocksTable,
    EndorsementsTable,
    FollowsTable,
    MoveSubscribersTable,
    MutesTable,
} from "../graph/tables.ts";
import type { LikesTable, ReactionsTable } from "../interactions/tables.ts";
import type { RateLimitsTable } from "../http/tables.ts";
import type { DeletedEntitiesTable, DeliveryBodiesTable } from "../federation/tables.ts";
import type { InstanceKeysTable, InstancesTable } from "../instances/tables.ts";
import type { JobPausesTable, JobsTable } from "../jobs/tables.ts";
import type { MediaTable, NoteMediaTable, ScheduledNoteMediaTable } from "../media/tables.ts";
import type {
    AsyncRefreshesTable,
    BookmarksTable,
    IdempotencyKeysTable,
    NoteMentionsTable,
    NotePinsTable,
    NotesTable,
    NoteTagsTable,
    NoteVersionsTable,
    RemoteNoteTotalsTable,
    ReplyBackfillsTable,
    ThreadMutesTable,
} from "../notes/tables.ts";
import type { DomainBlocksTable } from "../moderation/tables.ts";
import type { MarkersTable } from "../markers/tables.ts";
import type { ListAccountsTable, ListsTable } from "../lists/tables.ts";
import type { ConversationNotesTable, ConversationsTable } from "../conversations/tables.ts";
import type { FilterKeywordsTable, FiltersTable, FilterStatusesTable } from "../filters/tables.ts";
import type { FeaturedTagsTable, TagFollowsTable, TagsTable } from "../tags/tables.ts";
import type { SuggestionDismissalsTable } from "../suggestions/tables.ts";
import type {
    NotePreviewCardsTable,
    PreviewCardProvidersTable,
    PreviewCardsTable,
} from "../previews/tables.ts";
import type {
    TrendingLinksTable,
    TrendingStatusesTable,
    TrendingTagsTable,
} from "../trends/tables.ts";
import type {
    NotificationPermissionsTable,
    NotificationPoliciesTable,
    NotificationRequestsTable,
    NotificationsTable,
} from "../notifications/tables.ts";
import type {
    PollBallotsTable,
    PollOptionsTable,
    PollsTable,
    PollVotesTable,
} from "../polls/tables.ts";
import type { ReportsTable } from "../reports/tables.ts";
import type { ScheduledNotesTable } from "../schedules/tables.ts";
import type { PushSubscriptionsTable, VapidKeysTable } from "../push/tables.ts";
import type { AccountSearchTable, NoteSearchTable } from "../search/tables.ts";
import type { Config } from "../kernel/config.ts";
import { jsonValues } from "./json_values.ts";
import { sqliteDialect } from "./sqlite.ts";

/** Every table, as migrations add them. */
export type Database = {
    access_tokens: AccessTokensTable;
    account_decorations: AccountDecorationsTable;
    account_domain_blocks: AccountDomainBlocksTable;
    account_emojis: AccountEmojisTable;
    account_notes: AccountNotesTable;
    account_roles: AccountRolesTable;
    account_search: AccountSearchTable;
    accounts: AccountsTable;
    announcement_dismissals: AnnouncementDismissalsTable;
    announcement_reactions: AnnouncementReactionsTable;
    announcements: AnnouncementsTable;
    apps: AppsTable;
    async_refreshes: AsyncRefreshesTable;
    conversation_notes: ConversationNotesTable;
    conversations: ConversationsTable;
    domain_blocks: DomainBlocksTable;
    emojis: EmojisTable;
    endorsements: EndorsementsTable;
    featured_tags: FeaturedTagsTable;
    filter_keywords: FilterKeywordsTable;
    filter_statuses: FilterStatusesTable;
    filters: FiltersTable;
    follows: FollowsTable;
    blocks: BlocksTable;
    bookmarks: BookmarksTable;
    move_subscribers: MoveSubscribersTable;
    mutes: MutesTable;
    identities: IdentitiesTable;
    idempotency_keys: IdempotencyKeysTable;
    instance_keys: InstanceKeysTable;
    instances: InstancesTable;
    jobs: JobsTable;
    job_pauses: JobPausesTable;
    delivery_bodies: DeliveryBodiesTable;
    deleted_entities: DeletedEntitiesTable;
    likes: LikesTable;
    list_accounts: ListAccountsTable;
    lists: ListsTable;
    markers: MarkersTable;
    media: MediaTable;
    note_emojis: NoteEmojisTable;
    note_media: NoteMediaTable;
    note_mentions: NoteMentionsTable;
    note_pins: NotePinsTable;
    note_search: NoteSearchTable;
    note_tags: NoteTagsTable;
    note_versions: NoteVersionsTable;
    notes: NotesTable;
    notification_permissions: NotificationPermissionsTable;
    notification_policies: NotificationPoliciesTable;
    notification_requests: NotificationRequestsTable;
    notifications: NotificationsTable;
    oauth_flows: OAuthFlowsTable;
    poll_ballots: PollBallotsTable;
    poll_options: PollOptionsTable;
    poll_votes: PollVotesTable;
    polls: PollsTable;
    push_subscriptions: PushSubscriptionsTable;
    rate_limits: RateLimitsTable;
    reactions: ReactionsTable;
    remote_note_totals: RemoteNoteTotalsTable;
    reply_backfills: ReplyBackfillsTable;
    roles: RolesTable;
    scheduled_notes: ScheduledNotesTable;
    scheduled_note_media: ScheduledNoteMediaTable;
    note_preview_cards: NotePreviewCardsTable;
    preview_card_providers: PreviewCardProvidersTable;
    preview_cards: PreviewCardsTable;
    reports: ReportsTable;
    tag_follows: TagFollowsTable;
    suggestion_dismissals: SuggestionDismissalsTable;
    tags: TagsTable;
    thread_mutes: ThreadMutesTable;
    trending_links: TrendingLinksTable;
    trending_statuses: TrendingStatusesTable;
    trending_tags: TrendingTagsTable;
    vapid_keys: VapidKeysTable;
    web_preferences: WebPreferencesTable;
};

/** Kysely on any of the dialects, set up the same way. Tests use it to open PGlite. */
export const connect = <DB = Database>(dialect: Dialect): Kysely<DB> =>
    new Kysely({ dialect, plugins: [jsonValues] });

/** Runs a trivial query, which fails if the database doesn't answer. */
export const ping = async <DB>(db: Kysely<DB>): Promise<void> => {
    await sql`select 1`.execute(db);
};

/**
 * Opens a SQLite file so `verso serve` and `verso work` can share it: in WAL mode, readers don't
 * wait for a writer, and a writer waits up to five seconds for another instead of failing
 * immediately.
 *
 * Commits don't wait for the disk, only checkpoints do, which makes writing about four times as
 * fast. A power cut or OS crash can lose the last commits, but never corrupts the file.
 *
 * @see https://www.sqlite.org/pragma.html#pragma_synchronous
 */
const openSqlite = (path: string) => {
    const database = new DatabaseSync(path);
    database.exec("PRAGMA journal_mode = WAL");
    database.exec("PRAGMA busy_timeout = 5000");
    database.exec("PRAGMA synchronous = NORMAL");

    return database;
};

/** How a pool connects, and how long it lets queries run. */
export type PoolOptions = {
    readonly size?: number;
    readonly connectTimeoutMs?: number;
    /** How long a query may run, and a transaction may wait idle, or 0 for no limit. */
    readonly statementTimeoutMs?: number;
};

/**
 * A pool of connections to Postgres. A connection that drops while idle, such as when Postgres
 * restarts, is logged and replaced on the next query: unhandled, its error would end the process.
 */
export const postgresPool = (url: string, options: PoolOptions = {}): pg.Pool => {
    const pool = new pg.Pool({
        connectionString: url,
        max: options.size,
        connectionTimeoutMillis: options.connectTimeoutMs,
        statement_timeout: options.statementTimeoutMs || undefined,
        idle_in_transaction_session_timeout: options.statementTimeoutMs || undefined,
    });
    pool.on("error", (error) => {
        getLogger(["verso", "db"]).warn("A database connection failed: {error}", { error });
    });

    return pool;
};

/**
 * Opens the configured database. Postgres connects lazily, on the first query. Migrations can run
 * longer than any query should, so they open it without a time limit.
 */
export const openDatabase = (
    config: Config["database"],
    options: { readonly forMigrations?: boolean } = {},
): Kysely<Database> =>
    connect(
        "postgres" in config
            ? new PostgresDialect({
                pool: postgresPool(config.postgres, {
                    size: config.pool_size,
                    connectTimeoutMs: config.connect_timeout_seconds * 1000,
                    statementTimeoutMs: options.forMigrations
                        ? 0
                        : config.statement_timeout_seconds * 1000,
                }),
            })
            : sqliteDialect(openSqlite(config.sqlite)),
    );
