<script lang="ts">
import type { Account } from "../../api/mod.ts";
import { formatCount, joinedText } from "./account-text.ts";

type Props = {
    account: Pick<
        Account,
        | "acct"
        | "statuses_count"
        | "following_count"
        | "followers_count"
        | "hide_collections"
        | "created_at"
    >;
    /** Whether it is the viewer's own account, whose lists stay open to them when hidden. */
    own: boolean;
};

let { account, own }: Props = $props();

const locale = navigator.language;
const linked = $derived(own || account.hide_collections !== true);
const people = $derived([
    { label: "Following", count: account.following_count, path: "following" },
    {
        label: account.followers_count === 1 ? "Follower" : "Followers",
        count: account.followers_count,
        path: "followers",
    },
]);
</script>

<ul class="profile-counts" aria-label="Counts">
    <li class="profile-counts__item">
        <strong class="profile-counts__count">{formatCount(account.statuses_count, locale)}</strong>
        {account.statuses_count === 1 ? "Post" : "Posts"}
    </li>
    {#each people as { label, count, path } (path)}
        <li>
            <svelte:element
                this={linked ? "a" : "span"}
                class="profile-counts__item"
                class:profile-counts__link={linked}
                href={linked ? `/@${account.acct}/${path}` : undefined}
            >
                <strong class="profile-counts__count">{formatCount(count, locale)}</strong>
                {label}
            </svelte:element>
        </li>
    {/each}
    <li class="profile-counts__item profile-counts__item--joined">
        Joined <time datetime={account.created_at}>{joinedText(account.created_at, locale)}</time>
    </li>
</ul>

<style>
@layer components {
    .profile-counts {
        display: flex;
        flex-wrap: wrap;
        gap: 0 var(--space-5);
        color: var(--muted);
        font-size: var(--text-meta);
    }

    /* Each is tall enough to press, and the row wraps between them. */
    .profile-counts__item {
        display: inline-block;
        padding-block: var(--space-2);
    }

    .profile-counts__count {
        color: var(--text);
        font-weight: 600;
    }

    .profile-counts__link {
        color: inherit;
        font-weight: inherit;
        text-decoration: none;

        &:hover,
        &:focus-visible {
            text-decoration: underline;
        }
    }
}
</style>
