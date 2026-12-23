import type { LucideIcon } from "@lucide/svelte";
import CloudOff from "@lucide/svelte/icons/cloud-off";

/** What an empty list shows. */
export type Empty = { icon: LucideIcon; title: string; hint?: string };

/** What shows where the app couldn't load something. The app's notice says why and has Retry. */
export const failedEmpty = (title: string): Empty => ({ icon: CloudOff, title });
