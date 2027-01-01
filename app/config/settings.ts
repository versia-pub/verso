/**
 * What routes, views and services read from config as they run: its sections, and values computed
 * from it once at startup.
 * @module
 */
import { dayMs, hourMs } from "../kernel/clock.ts";
import type { Config } from "./config.ts";
import {
    Instance,
    Limits,
    MediaLimits,
    Permissions,
    SearchLimits,
    StreamingLimits,
    TimelinesAccess,
} from "./config_sections.ts";

export type Settings = {
    /** How long a job that failed for good is retained. */
    readonly deadLetterMs: number;
    /** How long an instance can go unreached before nothing more is sent to it. */
    readonly unreachableMs: number;
    /**
     * How long an upload that was never attached to a status is retained, and unused remote media.
     */
    readonly unattachedMs: number;
    /** For how long a delivery is retried. */
    readonly deliveryMs: number;
    /** How long a push service has to respond. */
    readonly pushTimeoutMs: number;
    /** How old statuses from other instances are pruned at, or `null` to keep them. */
    readonly remoteStatusMs: number | null;
    /** How old preview cards are pruned at, or `null` to keep them. */
    readonly previewCardMs: number | null;
    /** Whether the files of remote media are cached, to be served by Verso. */
    readonly cacheRemoteMedia: boolean;
    /** How long ago the files of remote attachments were cached when they are removed. */
    readonly remoteMediaMs: number;
    readonly instance: Config["instance"];
    readonly limits: Config["limits"];
    readonly auth: Config["auth"];
    readonly streaming: Config["streaming"];
    readonly search: Config["search"];
    readonly timelines_access: Config["timelines_access"];
    readonly permissions: Config["permissions"];
    /** How big uploaded files and remote images that are cached may be, and their pixels. */
    readonly media: MediaLimits;
    readonly federation: Pick<Config["federation"], "blocked_domains" | "silent_blocks">;
};

/** The settings `config` produces. */
export const settingsOf = (config: Config): Settings => ({
    deadLetterMs: config.jobs.dead_letter_days * dayMs,
    unreachableMs: config.federation.unreachable_days * dayMs,
    unattachedMs: config.media.unattached_hours * hourMs,
    deliveryMs: config.federation.delivery_hours * hourMs,
    pushTimeoutMs: config.push.timeout_seconds * 1000,
    remoteStatusMs: config.federation.remote_status_days === undefined
        ? null
        : config.federation.remote_status_days * dayMs,
    previewCardMs: config.media.preview_card_days === undefined
        ? null
        : config.media.preview_card_days * dayMs,
    cacheRemoteMedia: config.media.cache_remote_media,
    remoteMediaMs: config.media.remote_media_days * dayMs,
    instance: config.instance,
    limits: config.limits,
    auth: config.auth,
    streaming: config.streaming,
    search: config.search,
    timelines_access: config.timelines_access,
    permissions: config.permissions,
    media: {
        max_pixels: config.media.max_pixels,
        max_upload_bytes: config.media.max_upload_bytes,
        max_file_bytes: config.media.max_file_bytes,
        max_emoji_bytes: config.media.max_emoji_bytes,
    },
    federation: {
        blocked_domains: config.federation.blocked_domains,
        silent_blocks: config.federation.silent_blocks,
    },
});

/** The settings an instance has when its config leaves them out. */
export const defaultSettings: Settings = {
    deadLetterMs: 30 * dayMs,
    unreachableMs: 7 * dayMs,
    unattachedMs: 24 * hourMs,
    deliveryMs: 48 * hourMs,
    pushTimeoutMs: 10_000,
    remoteStatusMs: null,
    previewCardMs: null,
    cacheRemoteMedia: true,
    remoteMediaMs: 30 * dayMs,
    instance: { ...Instance.parse({}), icon: undefined, thumbnail: undefined },
    limits: Limits.parse({}),
    auth: { issuers: [], dev_login: false, timeout_seconds: 15 },
    streaming: StreamingLimits.parse({}),
    search: SearchLimits.parse({}),
    timelines_access: TimelinesAccess.parse({}),
    permissions: Permissions.parse({}),
    media: MediaLimits.parse({}),
    federation: { blocked_domains: [], silent_blocks: false },
};
