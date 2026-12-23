import { assertEquals } from "@std/assert";
import { Client } from "@versia/client-api";
import { defaultSettings } from "../config/settings.ts";
import { routes } from "../routes.ts";
import { openApiDocument } from "./openapi.ts";

/**
 * The client method for each operation of the client API, called as a client would. Each must make
 * the request its operation describes. A new route needs one here, and one in the client.
 */
const calls: Record<string, (client: Client) => unknown> = {
    "POST /api/v1/apps": (c) => c.oauth.registerApp({ client_name: "App", redirect_uris: [] }),
    "GET /api/v1/apps/verify_credentials": (c) => c.oauth.verifyApp(),
    "GET /oauth/authorize": (c) => c.oauth.authorizationUrl({ client_id: "1", redirect_uri: "" }),
    "POST /oauth/token": (c) => c.oauth.appToken(app),
    "POST /oauth/revoke": (c) => c.oauth.revoke(app, "token"),
    "GET /.well-known/oauth-authorization-server": (c) => c.oauth.metadata(),
    "GET /oauth/userinfo": (c) => c.oauth.userInfo(),

    "GET /api/v2/instance": (c) => c.instance.get(),
    "GET /api/v1/instance": (c) => c.instance.getV1(),
    "GET /api/v1/instance/rules": (c) => c.instance.rules(),
    "GET /api/v1/instance/extended_description": (c) => c.instance.extendedDescription(),
    "GET /api/v1/instance/privacy_policy": (c) => c.instance.privacyPolicy(),
    "GET /api/v1/instance/terms_of_service": (c) => c.instance.termsOfService(),
    "GET /api/v1/instance/terms_of_service/{date}": (c) => c.instance.termsOfService("2026-01-01"),
    "GET /api/v1/instance/peers": (c) => c.instance.peers(),
    "GET /api/v1/instance/activity": (c) => c.instance.activity(),
    "GET /api/v1/instance/languages": (c) => c.instance.languages(),
    "GET /api/v1/instance/domain_blocks": (c) => c.instance.domainBlocks(),

    "GET /api/v1/accounts/verify_credentials": (c) => c.accounts.verifyCredentials(),
    "PATCH /api/v1/accounts/update_credentials": (c) => c.accounts.updateCredentials({}),
    "GET /api/v1/preferences": (c) => c.accounts.preferences(),
    "GET /api/v1/web_preferences": (c) => c.accounts.webPreferences(),
    "PUT /api/v1/web_preferences": (c) => c.accounts.saveWebPreferences({}, { ifMatch: '"0"' }),
    "GET /api/v1/profile": (c) => c.accounts.profile(),
    "PATCH /api/v1/profile": (c) => c.accounts.updateProfile({ show_media: false }),
    "DELETE /api/v1/profile/avatar": (c) => c.accounts.deleteAvatar(),
    "DELETE /api/v1/profile/header": (c) => c.accounts.deleteHeader(),
    "DELETE /api/v1/profile/avatar_overlays": (c) => c.accounts.deleteAvatarOverlays(),
    "DELETE /api/v1/profile/avatar_mask": (c) => c.accounts.deleteAvatarMask(),
    "DELETE /api/v1/profile/background": (c) => c.accounts.deleteBackground(),
    "DELETE /api/v1/profile/audio": (c) => c.accounts.deleteAudio(),
    "GET /api/v1/accounts": (c) => c.accounts.getMany(["1"]),
    "GET /api/v1/accounts/{id}": (c) => c.accounts.get("1"),
    "GET /api/v1/accounts/lookup": (c) => c.accounts.lookup("alice"),
    "GET /api/v1/accounts/search": (c) => c.accounts.search({ q: "alice" }),
    "GET /api/v1/directory": (c) => c.accounts.directory(),
    "GET /api/v1/accounts/{id}/statuses": (c) => c.accounts.statuses("1"),
    "GET /api/v1/accounts/{id}/followers": (c) => c.accounts.followers("1"),
    "GET /api/v1/accounts/{id}/following": (c) => c.accounts.following("1"),
    "GET /api/v1/accounts/relationships": (c) => c.accounts.relationships(["1"]),
    "GET /api/v1/accounts/familiar_followers": (c) => c.accounts.familiarFollowers(["1"]),
    "POST /api/v1/accounts/{id}/follow": (c) => c.accounts.follow("1"),
    "POST /api/v1/accounts/{id}/unfollow": (c) => c.accounts.unfollow("1"),
    "POST /api/v1/accounts/{id}/remove_from_followers": (c) => c.accounts.removeFromFollowers("1"),
    "POST /api/v1/accounts/{id}/block": (c) => c.accounts.block("1"),
    "POST /api/v1/accounts/{id}/unblock": (c) => c.accounts.unblock("1"),
    "POST /api/v1/accounts/{id}/mute": (c) => c.accounts.mute("1"),
    "POST /api/v1/accounts/{id}/unmute": (c) => c.accounts.unmute("1"),
    "POST /api/v1/accounts/{id}/note": (c) => c.accounts.note("1", ""),
    "POST /api/v1/accounts/{id}/pin": (c) => c.accounts.pin("1"),
    "POST /api/v1/accounts/{id}/unpin": (c) => c.accounts.unpin("1"),
    "POST /api/v1/accounts/{id}/endorse": (c) => c.accounts.endorse("1"),
    "POST /api/v1/accounts/{id}/unendorse": (c) => c.accounts.unendorse("1"),
    "GET /api/v1/accounts/{id}/endorsements": (c) => c.accounts.endorsements("1"),
    "GET /api/v1/endorsements": (c) => c.endorsements.list(),
    "GET /api/v1/featured_tags": (c) => c.featuredTags.list(),
    "POST /api/v1/featured_tags": (c) => c.featuredTags.feature("cats"),
    "DELETE /api/v1/featured_tags/{id}": (c) => c.featuredTags.unfeature("1"),
    "GET /api/v1/featured_tags/suggestions": (c) => c.featuredTags.suggestions(),
    "GET /api/v1/accounts/{id}/featured_tags": (c) => c.accounts.featuredTags("1"),
    "GET /api/v1/tags/{name}": (c) => c.tags.get("cats"),
    "GET /api/v2/suggestions": (c) => c.suggestions.list(),
    "DELETE /api/v1/suggestions/{id}": (c) => c.suggestions.dismiss("1"),
    "GET /api/v1/trends/tags": (c) => c.trends.tags(),
    "GET /api/v1/trends/statuses": (c) => c.trends.statuses(),
    "GET /api/v1/trends/links": (c) => c.trends.links(),
    "POST /api/v1/tags/{name}/feature": (c) => c.tags.feature("cats"),
    "POST /api/v1/tags/{name}/unfeature": (c) => c.tags.unfeature("cats"),
    "POST /api/v1/tags/{name}/follow": (c) => c.tags.follow("cats"),
    "POST /api/v1/tags/{name}/unfollow": (c) => c.tags.unfollow("cats"),
    "GET /api/v1/followed_tags": (c) => c.followedTags.list(),
    "GET /api/v1/timelines/list/{list_id}": (c) => c.timelines.list("1"),
    "GET /api/v1/conversations": (c) => c.conversations.list(),
    "DELETE /api/v1/conversations/{id}": (c) => c.conversations.delete("1"),
    "POST /api/v1/conversations/{id}/read": (c) => c.conversations.read("1"),
    "POST /api/v1/conversations/{id}/unread": (c) => c.conversations.unread("1"),
    "GET /api/v1/lists": (c) => c.lists.list(),
    "GET /api/v1/lists/{id}": (c) => c.lists.get("1"),
    "POST /api/v1/lists": (c) => c.lists.create({ title: "Friends" }),
    "PUT /api/v1/lists/{id}": (c) => c.lists.update("1", { title: "Friends" }),
    "DELETE /api/v1/lists/{id}": (c) => c.lists.delete("1"),
    "GET /api/v1/lists/{id}/accounts": (c) => c.lists.accounts("1"),
    "POST /api/v1/lists/{id}/accounts": (c) => c.lists.addAccounts("1", ["1"]),
    "DELETE /api/v1/lists/{id}/accounts": (c) => c.lists.removeAccounts("1", ["1"]),
    "GET /api/v1/accounts/{id}/lists": (c) => c.accounts.lists("1"),
    "GET /api/v2/filters": (c) => c.filters.list(),
    "GET /api/v2/filters/{id}": (c) => c.filters.get("1"),
    "POST /api/v2/filters": (c) => c.filters.create({ title: "Cats", context: ["home"] }),
    "PUT /api/v2/filters/{id}": (c) => c.filters.update("1", { title: "Cats" }),
    "DELETE /api/v2/filters/{id}": (c) => c.filters.delete("1"),
    "GET /api/v2/filters/{filter_id}/keywords": (c) => c.filters.keywords("1"),
    "POST /api/v2/filters/{filter_id}/keywords": (c) =>
        c.filters.addKeyword("1", { keyword: "cat" }),
    "GET /api/v2/filters/keywords/{id}": (c) => c.filters.keyword("1"),
    "PUT /api/v2/filters/keywords/{id}": (c) => c.filters.updateKeyword("1", { keyword: "cat" }),
    "DELETE /api/v2/filters/keywords/{id}": (c) => c.filters.removeKeyword("1"),
    "GET /api/v2/filters/{filter_id}/statuses": (c) => c.filters.statuses("1"),
    "POST /api/v2/filters/{filter_id}/statuses": (c) => c.filters.addStatus("1", "1"),
    "GET /api/v2/filters/statuses/{id}": (c) => c.filters.status("1"),
    "DELETE /api/v2/filters/statuses/{id}": (c) => c.filters.removeStatus("1"),

    "GET /api/v1/follow_requests": (c) => c.followRequests.list(),
    "POST /api/v1/follow_requests/{id}/authorize": (c) => c.followRequests.authorize("1"),
    "POST /api/v1/follow_requests/{id}/reject": (c) => c.followRequests.reject("1"),
    "GET /api/v1/blocks": (c) => c.blocks.list(),
    "GET /api/v1/mutes": (c) => c.mutes.list(),
    "GET /api/v1/domain_blocks": (c) => c.domainBlocks.list(),
    "POST /api/v1/domain_blocks": (c) => c.domainBlocks.block("b.example"),
    "DELETE /api/v1/domain_blocks": (c) => c.domainBlocks.unblock("b.example"),
    "GET /api/v1/domain_blocks/preview": (c) => c.domainBlocks.preview("b.example"),

    "POST /api/v1/statuses": (c) => c.statuses.post({ status: "Hi" }),
    "GET /api/v1/statuses": (c) => c.statuses.getMany(["1"]),
    "GET /api/v1/statuses/{id}": (c) => c.statuses.get("1"),
    "PUT /api/v1/statuses/{id}": (c) => c.statuses.edit("1", { status: "Hi" }),
    "DELETE /api/v1/statuses/{id}": (c) => c.statuses.delete("1"),
    "GET /api/v1/statuses/{id}/source": (c) => c.statuses.source("1"),
    "GET /api/v1/statuses/{id}/context": (c) => c.statuses.context("1"),
    "GET /api/v1_alpha/async_refreshes/{id}": (c) => c.statuses.asyncRefresh("1"),
    "GET /api/v1/statuses/{id}/history": (c) => c.statuses.history("1"),
    "GET /api/v1/polls/{id}": (c) => c.polls.get("1"),
    "POST /api/v1/polls/{id}/votes": (c) => c.polls.vote("1", [0]),
    "POST /api/v1/reports": (c) => c.reports.create({ account_id: "1" }),
    "GET /api/v1/admin/reports": (c) => c.admin.reports.list(),
    "GET /api/v1/admin/reports/{id}": (c) => c.admin.reports.get("1"),
    "POST /api/v1/admin/reports/{id}/resolve": (c) => c.admin.reports.resolve("1"),
    "POST /api/v1/admin/reports/{id}/reopen": (c) => c.admin.reports.reopen("1"),
    "GET /api/v2/admin/accounts": (c) => c.admin.accounts.list(),
    "GET /api/v1/admin/accounts/{id}": (c) => c.admin.accounts.get("1"),
    "POST /api/v1/admin/accounts/{id}/action": (c) =>
        c.admin.accounts.act("1", { type: "silence" }),
    "POST /api/v1/admin/accounts/{id}/unsilence": (c) => c.admin.accounts.unsilence("1"),
    "POST /api/v1/admin/accounts/{id}/unsuspend": (c) => c.admin.accounts.unsuspend("1"),
    "DELETE /api/v1/admin/accounts/{id}": (c) => c.admin.accounts.delete("1"),
    "GET /api/v1/admin/domain_blocks": (c) => c.admin.domainBlocks.list(),
    "GET /api/v1/admin/domain_blocks/{id}": (c) => c.admin.domainBlocks.get("1"),
    "POST /api/v1/admin/domain_blocks": (c) => c.admin.domainBlocks.create("b.example"),
    "PUT /api/v1/admin/domain_blocks/{id}": (c) =>
        c.admin.domainBlocks.update("1", { obfuscate: true }),
    "DELETE /api/v1/admin/domain_blocks/{id}": (c) => c.admin.domainBlocks.delete("1"),
    "GET /api/v1/announcements": (c) => c.announcements.list(),
    "POST /api/v1/announcements/{id}/dismiss": (c) => c.announcements.dismiss("1"),
    "PUT /api/v1/announcements/{id}/reactions/{name}": (c) => c.announcements.react("1", "👍"),
    "DELETE /api/v1/announcements/{id}/reactions/{name}": (c) => c.announcements.unreact("1", "👍"),
    "GET /api/v1/scheduled_statuses": (c) => c.scheduledStatuses.list(),
    "GET /api/v1/scheduled_statuses/{id}": (c) => c.scheduledStatuses.get("1"),
    "PUT /api/v1/scheduled_statuses/{id}": (c) =>
        c.scheduledStatuses.update("1", "2030-01-01T00:00:00.000Z"),
    "DELETE /api/v1/scheduled_statuses/{id}": (c) => c.scheduledStatuses.delete("1"),
    "POST /api/v1/statuses/{id}/favourite": (c) => c.statuses.favourite("1"),
    "POST /api/v1/statuses/{id}/unfavourite": (c) => c.statuses.unfavourite("1"),
    "GET /api/v1/statuses/{id}/favourited_by": (c) => c.statuses.favouritedBy("1"),
    "POST /api/v1/statuses/{id}/reblog": (c) => c.statuses.reblog("1"),
    "POST /api/v1/statuses/{id}/unreblog": (c) => c.statuses.unreblog("1"),
    "GET /api/v1/statuses/{id}/reblogged_by": (c) => c.statuses.rebloggedBy("1"),
    "GET /api/v1/statuses/{id}/quotes": (c) => c.statuses.quotes("1"),
    "POST /api/v1/statuses/{id}/quotes/{quote_id}/revoke": (c) => c.statuses.revokeQuote("1", "2"),
    "POST /api/v1/statuses/{id}/pin": (c) => c.statuses.pin("1"),
    "POST /api/v1/statuses/{id}/unpin": (c) => c.statuses.unpin("1"),
    "GET /api/v1/statuses/{id}/reactions": (c) => c.statuses.reactions("1"),
    "POST /api/v1/statuses/{id}/react/{name}": (c) => c.statuses.react("1", "👍"),
    "POST /api/v1/statuses/{id}/unreact/{name}": (c) => c.statuses.unreact("1", "👍"),
    "GET /api/v1/statuses/{id}/reactions/{name}": (c) => c.statuses.reactedBy("1", "👍"),
    "GET /api/v1/favourites": (c) => c.favourites.list(),
    "POST /api/v1/statuses/{id}/bookmark": (c) => c.statuses.bookmark("1"),
    "POST /api/v1/statuses/{id}/unbookmark": (c) => c.statuses.unbookmark("1"),
    "GET /api/v1/bookmarks": (c) => c.bookmarks.list(),
    "POST /api/v1/statuses/{id}/mute": (c) => c.statuses.mute("1"),
    "POST /api/v1/statuses/{id}/unmute": (c) => c.statuses.unmute("1"),

    "POST /api/v2/media": (c) => c.media.upload({ file: new Blob([]) }),
    "PUT /api/v1/media/{id}": (c) => c.media.update("1", {}),
    "GET /api/v1/media/{id}": (c) => c.media.get("1"),
    "DELETE /api/v1/media/{id}": (c) => c.media.delete("1"),

    "GET /api/v1/timelines/home": (c) => c.timelines.home(),
    "GET /api/v1/timelines/public": (c) => c.timelines.public(),
    "GET /api/v1/timelines/tag/{hashtag}": (c) => c.timelines.tag("cats"),
    "GET /api/v1/timelines/link": (c) => c.timelines.link("https://example.org/a"),

    "GET /api/v1/notifications": (c) => c.notifications.list(),
    "GET /api/v1/notifications/{id}": (c) => c.notifications.get("1"),
    "GET /api/v1/notifications/unread_count": (c) => c.notifications.unreadCount(),
    "POST /api/v1/notifications/{id}/dismiss": (c) => c.notifications.dismiss("1"),
    "POST /api/v1/notifications/clear": (c) => c.notifications.clear(),
    "GET /api/v2/notifications/policy": (c) => c.notifications.policy(),
    "PATCH /api/v2/notifications/policy": (c) => c.notifications.updatePolicy({}),
    "GET /api/v1/notifications/requests": (c) => c.notifications.requests(),
    "GET /api/v1/notifications/requests/{id}": (c) => c.notifications.request("1"),
    "POST /api/v1/notifications/requests/{id}/accept": (c) => c.notifications.acceptRequest("1"),
    "POST /api/v1/notifications/requests/{id}/dismiss": (c) => c.notifications.dismissRequest("1"),
    "POST /api/v1/notifications/requests/accept": (c) => c.notifications.acceptRequests(["1"]),
    "POST /api/v1/notifications/requests/dismiss": (c) => c.notifications.dismissRequests(["1"]),
    "GET /api/v1/notifications/requests/merged": (c) => c.notifications.requestsMerged(),
    "GET /api/v2/notifications": (c) => c.groupedNotifications.list(),
    "GET /api/v2/notifications/{group_key}": (c) => c.groupedNotifications.get("1"),
    "GET /api/v2/notifications/{group_key}/accounts": (c) => c.groupedNotifications.accounts("1"),
    "GET /api/v2/notifications/unread_count": (c) => c.groupedNotifications.unreadCount(),
    "POST /api/v2/notifications/{group_key}/dismiss": (c) => c.groupedNotifications.dismiss("1"),
    "POST /api/v2/notifications/clear": (c) => c.groupedNotifications.clear(),
    "GET /api/v1/markers": (c) => c.markers.get(["home"]),
    "POST /api/v1/markers": (c) => c.markers.set({}),

    "POST /api/v1/push/subscription": (c) =>
        c.push.subscribe({ endpoint: "https://push.example", keys: { p256dh: "", auth: "" } }),
    "GET /api/v1/push/subscription": (c) => c.push.get(),
    "PUT /api/v1/push/subscription": (c) => c.push.update({}),
    "DELETE /api/v1/push/subscription": (c) => c.push.unsubscribe(),

    "GET /api/v2/search": (c) => c.search({ q: "cats" }),

    "GET /api/v1/custom_emojis": (c) => c.emojis.list(),
    "POST /api/v1/emojis": (c) => c.emojis.create({ shortcode: "blob", element: new Blob([]) }),
    "GET /api/v1/emojis/{id}": (c) => c.emojis.get("1"),
    "PATCH /api/v1/emojis/{id}": (c) => c.emojis.update("1", {}),
    "DELETE /api/v1/emojis/{id}": (c) => c.emojis.delete("1"),

    "GET /api/v1/roles": (c) => c.roles.list(),
    "POST /api/v1/roles": (c) => c.roles.create({ name: "Mod" }),
    "GET /api/v1/roles/{id}": (c) => c.roles.get("1"),
    "PATCH /api/v1/roles/{id}": (c) => c.roles.update("1", {}),
    "DELETE /api/v1/roles/{id}": (c) => c.roles.delete("1"),
    "GET /api/v1/accounts/{id}/roles": (c) => c.roles.ofAccount("1"),
    "POST /api/v1/accounts/{id}/roles/{role_id}": (c) => c.roles.give("1", "2"),
    "DELETE /api/v1/accounts/{id}/roles/{role_id}": (c) => c.roles.take("1", "2"),
    "GET /api/v1/migration": (c) => c.migration.get(),
    "PUT /api/v1/migration/previous": (c) => c.migration.setPrevious("alice@example.com"),
    "DELETE /api/v1/migration/previous": (c) => c.migration.removePrevious(),
    "POST /api/v1/migration/move": (c) => c.migration.move("alice@example.com"),
    "DELETE /api/v1/migration/move": (c) => c.migration.cancelMove(),
};

/** Operations no client method makes, and why. */
const uncalled: Record<string, string> = {
    "GET /api/v1/trends": "Mastodon's old name for /api/v1/trends/tags, which `trends.tags` calls",
    "GET /api/v1/admin/accounts":
        "Mastodon's old version of /api/v2/admin/accounts, which `admin.accounts.list` calls",
    "GET /api/v1/streaming":
        "A WebSocket, which `streaming.connect` opens, tested in client.test.ts",
    "GET /api/v1/streaming/health": "A health check for monitoring, not for clients",
    "POST /oauth/authorize/issuer": "A page the user's browser submits, while logging in",
    "DELETE /api/web/push_subscriptions/{token}":
        "The `Unsubscribe-URL` of a push, for push services rather than clients",
    "GET /oauth/callback": "Where the issuer sends the user's browser back to",
    "GET /oauth/consent": "A page the user's browser shows",
    "POST /oauth/consent": "A page the user's browser submits",
    "POST /oauth/userinfo": "The same as `GET`, which `oauth.userInfo` calls, for OpenID Connect",
};

const app = { client_id: "1", client_secret: "2" };

const { paths } = openApiDocument(
    routes(defaultSettings),
    { title: "social.example", version: "0.0.0" },
    "https://social.example",
);

/** Each operation of the client API, as `METHOD /path`, with its parameters in braces. */
const operations = Object.entries(paths)
    .filter(([path]) => /^\/(api|oauth)\/|^\/\.well-known\/oauth-/.test(path))
    .flatMap(([path, methods]) =>
        Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`)
    );

/** Whether `request` is for `operation`, whatever its parameters. */
const isFor = (operation: string, request: Request | URL) => {
    const [method, template] = operation.split(" ");
    const pattern = new RegExp(
        `^${template.replaceAll(".", "\\.").replaceAll(/\{[^}]+\}/g, "[^/]+")}$`,
    );
    const url = request instanceof URL ? request : new URL(request.url);

    return (request instanceof URL ? "GET" : request.method) === method &&
        pattern.test(url.pathname);
};

Deno.test("each operation of the client API has a client method, or a reason it has none", () => {
    assertEquals([...Object.keys(calls), ...Object.keys(uncalled)].sort(), operations.sort());
});

Deno.test("each client method makes the request of its operation", async () => {
    const wrong: string[] = [];

    for (const [operation, call] of Object.entries(calls)) {
        const sent: Request[] = [];
        const client = new Client("https://social.example", {
            token: "token",
            fetch: (input, init) => {
                sent.push(new Request(input, init));
                return Promise.resolve(Response.json({ error: "Nope" }, { status: 500 }));
            },
        });

        const result = await Promise.resolve(call(client)).catch(() => undefined);
        const made = result instanceof URL ? [result] : sent;
        if (made.length !== 1 || !isFor(operation, made[0])) wrong.push(operation);
    }

    assertEquals(wrong, []);
});
