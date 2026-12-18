/**
 * Every page Verso renders itself, by its address.
 * @module
 */
import type { ViewRoute } from "../http/views.tsx";
import { frontView } from "./front.tsx";
import { profileView } from "./profile.tsx";
import { statusView } from "./status.tsx";
import { tagView } from "./tag.tsx";

/** The pages Verso renders itself. */
export const views: readonly ViewRoute[] = [
    {
        path: "/",
        render: (ctx) => frontView(ctx),
    },
    // The profile's tabs and follow lists show the profile, before `/:id`, which they'd match.
    ...["", "/with_replies", "/media", "/followers", "/following"].map((tab): ViewRoute => ({
        path: `/:acct{@[^/]+}${tab}`,
        permission: "read:account",
        render: (ctx, params) => profileView(ctx, params.acct ?? ""),
    })),
    {
        path: "/:acct{@[^/]+}/:id",
        permission: "read:note",
        render: (ctx, params) => statusView(ctx, params.acct ?? "", params.id ?? ""),
    },
    {
        path: "/tags/:name",
        permission: "read:note",
        render: (ctx, params) => tagView(ctx, params.name ?? ""),
    },
];
