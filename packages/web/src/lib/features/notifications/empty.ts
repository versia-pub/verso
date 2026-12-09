import type { LucideIcon } from "@lucide/svelte";
import AtSign from "@lucide/svelte/icons/at-sign";
import Bell from "@lucide/svelte/icons/bell";
import UserPlus from "@lucide/svelte/icons/user-plus";

export type Empty = { icon: LucideIcon; title: string; hint?: string };

export const EMPTY_ALL: Empty = {
    icon: Bell,
    title: "No notifications yet",
    hint: "When people follow you or reply to, boost or like your posts, it shows up here.",
};

export const EMPTY_MENTIONS: Empty = {
    icon: AtSign,
    title: "No mentions yet",
    hint: "Posts that mention or quote you show up here.",
};

export const EMPTY_REQUESTS: Empty = {
    icon: UserPlus,
    title: "No follow requests",
    hint: "When someone asks to follow you, you can accept or decline them here.",
};
