import { z } from "zod";
import { Account, CredentialAccount, FamiliarFollowers, Profile } from "../account.ts";
import { Preferences } from "../preferences.ts";
import { Relationship } from "../relationship.ts";
import { List } from "../list.ts";
import { Status } from "../status.ts";
import { FeaturedTag } from "../tag.ts";
import type {
    AccountCredentialsUpdate,
    AccountFollow,
    AccountMute,
    ProfileUpdate,
} from "../requests/accounts.ts";
import { type CallOptions, type Http, parse, path } from "./http.ts";
import { Page, type PageQuery } from "./pages.ts";

/** Settings for Verso's web app, which only it reads. */
const Settings = z.record(z.string(), z.unknown());

/** The viewer's settings for Verso's web app, and the ETag of this version of them. */
export type WebPreferences = {
    readonly data: Record<string, unknown>;
    readonly etag: string;
};

/** Which of an account's statuses to list. */
export type AccountStatusesQuery = PageQuery & {
    readonly exclude_replies?: boolean;
    readonly exclude_reblogs?: boolean;
    readonly exclude_direct?: boolean;
    readonly only_media?: boolean;
    /** Only those pinned to the profile. */
    readonly pinned?: boolean;
    /** Only those with this hashtag, without the `#`. */
    readonly tagged?: string;
};

/** Which accounts to search for. Results come by offset, not in linked pages. */
export type AccountSearchQuery = {
    /** A name or username, or a `username@domain` address. */
    readonly q: string;
    readonly limit?: number;
    /** How many results to skip. */
    readonly offset?: number;
    /** Whether to fetch a remote account `q` names exactly, if the instance doesn't know it. */
    readonly resolve?: boolean;
    /** Only accounts the viewer follows. */
    readonly following?: boolean;
};

/** Which page of the profile directory to list. Results come by offset, not in linked pages. */
export type DirectoryQuery = {
    readonly limit?: number;
    /** How many results to skip. */
    readonly offset?: number;
    /** `active`, the default, lists those who posted most recently first; `new`, the newest. */
    readonly order?: "active" | "new";
    /** Only local accounts. */
    readonly local?: boolean;
};

/** Whether `changes` has a file, which makes it a form. */
const hasFiles = (changes: AccountCredentialsUpdate | ProfileUpdate): boolean =>
    [
        changes.avatar,
        changes.header,
        changes.avatar_overlays?.[0],
        changes.avatar_mask,
        changes.background,
        changes.audio,
    ].some((file) => file !== undefined);

/** Accounts, the viewer's own, and how the viewer is connected to others. */
export class AccountMethods {
    constructor(private readonly http: Http) {}

    /**
     * The viewer's own account, with their settings.
     * @see https://docs.joinmastodon.org/methods/accounts/#verify_credentials
     */
    verifyCredentials(options?: CallOptions): Promise<CredentialAccount> {
        return this.http.json(
            CredentialAccount,
            "GET",
            "/api/v1/accounts/verify_credentials",
            options,
        );
    }

    /**
     * The viewer's preferences, which clients share.
     * @see https://docs.joinmastodon.org/methods/preferences/#get
     */
    preferences(options?: CallOptions): Promise<Preferences> {
        return this.http.json(Preferences, "GET", "/api/v1/preferences", options);
    }

    /**
     * The viewer's settings for Verso's web app, or an empty object if it saved none, with the
     * ETag of this version of them.
     */
    async webPreferences(options?: CallOptions): Promise<WebPreferences> {
        const response = await this.http.send("GET", "/api/v1/web_preferences", options);

        return { data: await parse(Settings, response), etag: response.headers.get("etag") ?? "" };
    }

    /**
     * Replaces the viewer's settings for Verso's web app. With `ifMatch`, an ETag from
     * {@link webPreferences}, they are only replaced if no one changed them since, and an
     * `ApiError` with status 412 is thrown if someone did. Returns the new ETag.
     */
    async saveWebPreferences(
        data: Readonly<Record<string, unknown>>,
        options: CallOptions & { readonly ifMatch?: string } = {},
    ): Promise<string> {
        const { ifMatch, ...rest } = options;
        const response = await this.http.send("PUT", "/api/v1/web_preferences", {
            ...rest,
            json: data,
            headers: ifMatch === undefined ? undefined : { "if-match": ifMatch },
        });
        await response.body?.cancel();

        return response.headers.get("etag") ?? "";
    }

    /**
     * Changes the viewer's profile and settings. Sent as a form if it has a file, and as JSON
     * if not.
     * @see https://docs.joinmastodon.org/methods/accounts/#update_credentials
     */
    updateCredentials(
        changes: AccountCredentialsUpdate,
        options?: CallOptions,
    ): Promise<CredentialAccount> {
        return this.http.json(CredentialAccount, "PATCH", "/api/v1/accounts/update_credentials", {
            ...options,
            ...hasFiles(changes) ? { form: changes } : { json: changes },
        });
    }

    /**
     * The viewer's own profile, as they wrote it.
     * @see https://docs.joinmastodon.org/methods/profile/#get
     */
    profile(options?: CallOptions): Promise<Profile> {
        return this.http.json(Profile, "GET", "/api/v1/profile", options);
    }

    /**
     * Changes the viewer's profile. Sent as a form if it has a file, and as JSON if not.
     * @see https://docs.joinmastodon.org/methods/profile/#update
     */
    updateProfile(changes: ProfileUpdate, options?: CallOptions): Promise<Profile> {
        return this.http.json(Profile, "PATCH", "/api/v1/profile", {
            ...options,
            ...hasFiles(changes) ? { form: changes } : { json: changes },
        });
    }

    /**
     * Removes the viewer's avatar, for the default one.
     * @see https://docs.joinmastodon.org/methods/profile/#delete-profile-avatar
     */
    deleteAvatar(options?: CallOptions): Promise<CredentialAccount> {
        return this.http.json(CredentialAccount, "DELETE", "/api/v1/profile/avatar", options);
    }

    /**
     * Removes the viewer's header, for the default one.
     * @see https://docs.joinmastodon.org/methods/profile/#delete-profile-header
     */
    deleteHeader(options?: CallOptions): Promise<CredentialAccount> {
        return this.http.json(CredentialAccount, "DELETE", "/api/v1/profile/header", options);
    }

    /** Removes the images drawn over the viewer's avatar. */
    deleteAvatarOverlays(options?: CallOptions): Promise<CredentialAccount> {
        return this.http.json(
            CredentialAccount,
            "DELETE",
            "/api/v1/profile/avatar_overlays",
            options,
        );
    }

    /** Removes the image that masks the viewer's avatar. */
    deleteAvatarMask(options?: CallOptions): Promise<CredentialAccount> {
        return this.http.json(CredentialAccount, "DELETE", "/api/v1/profile/avatar_mask", options);
    }

    /** Removes the viewer's profile background. */
    deleteBackground(options?: CallOptions): Promise<CredentialAccount> {
        return this.http.json(CredentialAccount, "DELETE", "/api/v1/profile/background", options);
    }

    /** Removes the sound of the viewer's profile. */
    deleteAudio(options?: CallOptions): Promise<CredentialAccount> {
        return this.http.json(CredentialAccount, "DELETE", "/api/v1/profile/audio", options);
    }

    /**
     * An account, by its id.
     * @see https://docs.joinmastodon.org/methods/accounts/#get
     */
    get(id: string, options?: CallOptions): Promise<Account> {
        return this.http.json(Account, "GET", path`/api/v1/accounts/${id}`, options);
    }

    /**
     * Several accounts, by their ids, in the same order, without those that don't exist. Mastodon
     * and Verso take at most 40 ids.
     * @see https://docs.joinmastodon.org/methods/accounts/#index
     */
    getMany(ids: readonly string[], options?: CallOptions): Promise<Account[]> {
        return this.http.json(z.array(Account), "GET", "/api/v1/accounts", {
            ...options,
            query: { id: ids },
        });
    }

    /**
     * An account, by its username, or `username@domain` for a remote one, which the instance may
     * fetch.
     * @see https://docs.joinmastodon.org/methods/accounts/#lookup
     */
    lookup(acct: string, options?: CallOptions): Promise<Account> {
        return this.http.json(Account, "GET", "/api/v1/accounts/lookup", {
            ...options,
            query: { acct },
        });
    }

    /**
     * Accounts matching a query, best first.
     * @see https://docs.joinmastodon.org/methods/accounts/#search
     */
    search(query: AccountSearchQuery, options?: CallOptions): Promise<Account[]> {
        return this.http.json(z.array(Account), "GET", "/api/v1/accounts/search", {
            ...options,
            query,
        });
    }

    /**
     * The accounts listed in the profile directory.
     * @see https://docs.joinmastodon.org/methods/directory/#get
     */
    directory(query: DirectoryQuery = {}, options?: CallOptions): Promise<Account[]> {
        return this.http.json(z.array(Account), "GET", "/api/v1/directory", { ...options, query });
    }

    /**
     * An account's statuses that the viewer may see, newest first.
     * @see https://docs.joinmastodon.org/methods/accounts/#statuses
     */
    statuses(
        id: string,
        query: AccountStatusesQuery = {},
        options?: CallOptions,
    ): Promise<Page<Status>> {
        return Page.get(this.http, Status, path`/api/v1/accounts/${id}/statuses`, query, options);
    }

    /**
     * The accounts following an account, newest first. An account that hides them shows them only
     * to itself.
     * @see https://docs.joinmastodon.org/methods/accounts/#followers
     */
    followers(id: string, query: PageQuery = {}, options?: CallOptions): Promise<Page<Account>> {
        return Page.get(this.http, Account, path`/api/v1/accounts/${id}/followers`, query, options);
    }

    /**
     * The accounts an account follows, newest first. An account that hides them shows them only to
     * itself.
     * @see https://docs.joinmastodon.org/methods/accounts/#following
     */
    following(id: string, query: PageQuery = {}, options?: CallOptions): Promise<Page<Account>> {
        return Page.get(this.http, Account, path`/api/v1/accounts/${id}/following`, query, options);
    }

    /**
     * How the viewer is connected to each of some accounts, in the same order.
     * @see https://docs.joinmastodon.org/methods/accounts/#relationships
     */
    relationships(ids: readonly string[], options?: CallOptions): Promise<Relationship[]> {
        return this.http.json(z.array(Relationship), "GET", "/api/v1/accounts/relationships", {
            ...options,
            query: { id: ids },
        });
    }

    /**
     * The viewer's lists that an account is in.
     * @see https://docs.joinmastodon.org/methods/accounts/#lists
     */
    lists(id: string, options?: CallOptions): Promise<List[]> {
        return this.http.json(z.array(List), "GET", path`/api/v1/accounts/${id}/lists`, options);
    }

    /**
     * The hashtags an account features on its profile. Remote accounts have none.
     * @see https://docs.joinmastodon.org/methods/accounts/#featured_tags
     */
    featuredTags(id: string, options?: CallOptions): Promise<FeaturedTag[]> {
        return this.http.json(
            z.array(FeaturedTag),
            "GET",
            path`/api/v1/accounts/${id}/featured_tags`,
            options,
        );
    }

    /**
     * For each of some accounts, the accounts the viewer follows that follow it.
     * @see https://docs.joinmastodon.org/methods/accounts/#familiar_followers
     */
    familiarFollowers(ids: readonly string[], options?: CallOptions): Promise<FamiliarFollowers[]> {
        return this.http.json(
            z.array(FamiliarFollowers),
            "GET",
            "/api/v1/accounts/familiar_followers",
            { ...options, query: { id: ids } },
        );
    }

    /**
     * Follows an account, or asks to if it approves its followers. Following it again changes the
     * options.
     * @see https://docs.joinmastodon.org/methods/accounts/#follow
     */
    follow(id: string, follow: AccountFollow = {}, options?: CallOptions): Promise<Relationship> {
        return this.relate(id, "follow", { ...options, json: follow });
    }

    /**
     * Stops following an account, or withdraws asking to.
     * @see https://docs.joinmastodon.org/methods/accounts/#unfollow
     */
    unfollow(id: string, options?: CallOptions): Promise<Relationship> {
        return this.relate(id, "unfollow", options);
    }

    /**
     * Makes an account stop following the viewer.
     * @see https://docs.joinmastodon.org/methods/accounts/#remove_from_followers
     */
    removeFromFollowers(id: string, options?: CallOptions): Promise<Relationship> {
        return this.relate(id, "remove_from_followers", options);
    }

    /**
     * Blocks an account. Unlike on Mastodon, follows between them stay, and no one is told.
     * @see https://docs.joinmastodon.org/methods/accounts/#block
     */
    block(id: string, options?: CallOptions): Promise<Relationship> {
        return this.relate(id, "block", options);
    }

    /**
     * Unblocks an account.
     * @see https://docs.joinmastodon.org/methods/accounts/#unblock
     */
    unblock(id: string, options?: CallOptions): Promise<Relationship> {
        return this.relate(id, "unblock", options);
    }

    /**
     * Mutes an account, hiding its statuses, and its notifications unless told not to.
     * @see https://docs.joinmastodon.org/methods/accounts/#mute
     */
    mute(id: string, mute: AccountMute = {}, options?: CallOptions): Promise<Relationship> {
        return this.relate(id, "mute", { ...options, json: mute });
    }

    /**
     * Unmutes an account.
     * @see https://docs.joinmastodon.org/methods/accounts/#unmute
     */
    unmute(id: string, options?: CallOptions): Promise<Relationship> {
        return this.relate(id, "unmute", options);
    }

    /**
     * Features an account the viewer follows on their profile.
     * @see https://docs.joinmastodon.org/methods/accounts/#pin
     */
    pin(id: string, options?: CallOptions): Promise<Relationship> {
        return this.relate(id, "pin", options);
    }

    /**
     * Stops featuring an account on the viewer's profile.
     * @see https://docs.joinmastodon.org/methods/accounts/#unpin
     */
    unpin(id: string, options?: CallOptions): Promise<Relationship> {
        return this.relate(id, "unpin", options);
    }

    /**
     * Features an account the viewer follows on their profile. The same as {@link pin}, under the
     * name Mastodon 4.4 gave it.
     * @see https://docs.joinmastodon.org/methods/accounts/#endorse
     */
    endorse(id: string, options?: CallOptions): Promise<Relationship> {
        return this.relate(id, "endorse", options);
    }

    /**
     * Stops featuring an account on the viewer's profile. The same as {@link unpin}.
     * @see https://docs.joinmastodon.org/methods/accounts/#unendorse
     */
    unendorse(id: string, options?: CallOptions): Promise<Relationship> {
        return this.relate(id, "unendorse", options);
    }

    /**
     * The accounts an account features on its profile, the latest featured first.
     * @see https://docs.joinmastodon.org/methods/accounts/#endorsements
     */
    endorsements(id: string, query: PageQuery = {}, options?: CallOptions): Promise<Page<Account>> {
        return Page.get(
            this.http,
            Account,
            path`/api/v1/accounts/${id}/endorsements`,
            query,
            options,
        );
    }

    /**
     * Sets the viewer's private note on an account, or removes it if empty.
     * @see https://docs.joinmastodon.org/methods/accounts/#note
     */
    note(id: string, comment: string, options?: CallOptions): Promise<Relationship> {
        return this.relate(id, "note", { ...options, json: { comment } });
    }

    /** Changes how the viewer is connected to an account, with `action`. */
    private relate(
        id: string,
        action: string,
        options?: CallOptions & { readonly json?: unknown },
    ): Promise<Relationship> {
        return this.http.json(
            Relationship,
            "POST",
            path`/api/v1/accounts/${id}/${action}`,
            options,
        );
    }
}
