import EyeOff from "@lucide/svelte/icons/eye-off";
import Image from "@lucide/svelte/icons/image";
import MessageCircle from "@lucide/svelte/icons/message-circle";
import PenLine from "@lucide/svelte/icons/pen-line";
import UserLock from "@lucide/svelte/icons/user-lock";
import UserPlus from "@lucide/svelte/icons/user-plus";
import Users from "@lucide/svelte/icons/users";
import type { Empty } from "../../ui/empty.ts";
import type { ProfileTab } from "./sources.ts";
import type { FollowSide } from "./tabs.ts";

/** What each tab says when it has no statuses. */
export const TAB_EMPTY: Record<ProfileTab, Empty> = {
    posts: { icon: PenLine, title: "No posts yet" },
    replies: { icon: MessageCircle, title: "No posts or replies yet" },
    media: { icon: Image, title: "No media yet" },
};

/** What each list of people says when it is empty. */
export const SIDE_EMPTY: Record<FollowSide, Empty> = {
    followers: { icon: Users, title: "No followers yet" },
    following: { icon: UserPlus, title: "Not following anyone yet" },
};

/** What a suspended profile says in place of what it holds. */
export const SUSPENDED: Empty = { icon: UserLock, title: "This account is suspended" };

/** What a list of people says when `name` hides it. */
export const hiddenEmpty = (side: FollowSide, name: string): Empty =>
    side === "followers"
        ? { icon: EyeOff, title: "Followers are hidden", hint: `${name} hides who follows them.` }
        : { icon: EyeOff, title: "Follows are hidden", hint: `${name} hides who they follow.` };
