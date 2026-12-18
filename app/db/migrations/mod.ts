import type { Migration } from "kysely/migration";
import { baseline } from "./0001_baseline.ts";

/** Every migration, by name. They run in name order. */
export const migrations: Record<string, Migration> = {
    "0001_baseline": baseline,
};
