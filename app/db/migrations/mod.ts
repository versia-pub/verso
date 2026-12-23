import type { Migration } from "kysely/migration";
import { baseline } from "./0001_baseline.ts";
import { mediaDuration } from "./0002_media_duration.ts";
import { removeResanitisingJobs } from "./0003_remove_resanitising_jobs.ts";
import { removeAsyncRefreshes } from "./0004_remove_async_refreshes.ts";
import { removeTrendingLinks } from "./0005_remove_trending_links.ts";

/** Every migration, by name. They run in name order. */
export const migrations: Record<string, Migration> = {
    "0001_baseline": baseline,
    "0002_media_duration": mediaDuration,
    "0003_remove_resanitising_jobs": removeResanitisingJobs,
    "0004_remove_async_refreshes": removeAsyncRefreshes,
    "0005_remove_trending_links": removeTrendingLinks,
};
