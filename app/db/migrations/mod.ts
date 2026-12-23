import type { Migration } from "kysely/migration";
import { baseline } from "./0001_baseline.ts";
import { mediaDuration } from "./0002_media_duration.ts";
import { removeResanitisingJobs } from "./0003_remove_resanitising_jobs.ts";

/** Every migration, by name. They run in name order. */
export const migrations: Record<string, Migration> = {
    "0001_baseline": baseline,
    "0002_media_duration": mediaDuration,
    "0003_remove_resanitising_jobs": removeResanitisingJobs,
};
