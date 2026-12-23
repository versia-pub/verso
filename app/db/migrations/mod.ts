import type { Migration } from "kysely/migration";
import { baseline } from "./0001_baseline.ts";
import { mediaDuration } from "./0002_media_duration.ts";

/** Every migration, by name. They run in name order. */
export const migrations: Record<string, Migration> = {
    "0001_baseline": baseline,
    "0002_media_duration": mediaDuration,
};
