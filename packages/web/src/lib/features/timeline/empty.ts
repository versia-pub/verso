import Globe from "@lucide/svelte/icons/globe";
import Hash from "@lucide/svelte/icons/hash";
import House from "@lucide/svelte/icons/house";
import List from "@lucide/svelte/icons/list";
import Users from "@lucide/svelte/icons/users";
import type { Empty } from "../../ui/empty.ts";
import type { TimelineKind } from "./sources.ts";

/** What the timeline says when it has no statuses. */
export const emptyOf = (timeline: TimelineKind): Empty => {
    switch (timeline.kind) {
        case "home":
            return {
                icon: House,
                title: "Nothing here yet",
                hint: "Posts from people you follow show up here.",
            };
        case "local":
            return {
                icon: Users,
                title: "No posts yet",
                hint: "Public posts from people on this server show up here.",
            };
        case "federated":
            return {
                icon: Globe,
                title: "No posts yet",
                hint: "Public posts from this server and ones it knows show up here.",
            };
        case "tag":
            return {
                icon: Hash,
                title: "No posts yet",
                hint: `Posts with #${timeline.tag} show up here.`,
            };
        case "list":
            return {
                icon: List,
                title: "No posts yet",
                hint: "Posts from people in this list show up here.",
            };
    }
};
