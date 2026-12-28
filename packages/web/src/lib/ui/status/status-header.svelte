<script lang="ts">
import Pencil from "@lucide/svelte/icons/pencil";
import { clock } from "../clock.svelte.ts";
import type { Account, Visibility } from "../../api/mod.ts";
import RelativeTime from "./relative-time.svelte";
import StatusAuthor from "./status-author.svelte";
import { fullTime, postedLabel } from "./time.ts";
import VisibilityMarker from "./visibility-marker.svelte";

type Props = {
    account: Account;
    /** The instance's domain, for a local account. */
    domain: string;
    /** The path of the status's page in the app, when it has one. */
    url?: string;
    /** When the status was posted. */
    createdAt: string;
    /** Who can see the status, shown beside the time unless it is public. */
    visibility: Visibility;
    /** When the status was last edited, or null if never. */
    editedAt: string | null;
    /** Shows the status's edit history. Without it an edit has no button. */
    onhistory?: () => void;
    /** The id of the author's name, for what is named by the author. */
    nameId: string;
    /**
     * One row, or the name over the handle: `stacked` keeps the markers and time beside the name,
     * and `focal` leaves them to the line under the post.
     */
    layout?: "row" | "stacked" | "focal";
};

let {
    account,
    domain,
    url,
    createdAt,
    visibility,
    editedAt,
    onhistory,
    nameId,
    layout = "row",
}: Props = $props();

const editShown = $derived(onhistory === undefined ? null : editedAt);
const marked = $derived(layout !== "focal" && (visibility !== "public" || editShown !== null));
</script>

<header
    class={["status-header", `status-header--${layout}`]}
    class:status-header--marked={marked}
>
    <StatusAuthor {account} {domain} {nameId} size={layout} />
    {#if layout !== "focal"}
        <span class="status-header__end">
            <VisibilityMarker {visibility} />
            {#if editShown !== null}
                <button type="button" class="status-header__edited"
                    aria-label="Edited, show history" aria-haspopup="dialog"
                    title="Edited {fullTime(editShown)}" onclick={onhistory}>
                    <Pencil size={16} aria-hidden="true" />
                </button>
            {/if}
            <svelte:element
                this={url === undefined ? "span" : "a"}
                class={["status-header__link", url !== undefined && "hit-area"]}
                href={url}
                aria-label={url === undefined ? undefined : postedLabel(createdAt, clock.now)}
            >
                <RelativeTime at={createdAt} />
            </svelte:element>
        </span>
    {/if}
</header>

<style>
@layer components {
    .status-header {
        display: flex;
        align-items: center;
        gap: var(--space-1);
        color: var(--muted);

        /* The handle and domain take a line under the name. */
        &.status-header--stacked,
        &.status-header--focal {
            flex-wrap: wrap;
            row-gap: 0;
        }

        /* Two lines centred on the avatar. */
        &.status-header--stacked {
            align-content: center;
            min-height: var(--post-avatar);
        }

        /* Less than an 8ch name (5.5rem), a 3ch domain (1.75), the gaps (0.75) and a date (5.25),
           with some to spare: the name takes a line of its own. Only a row's header has a container. */
        @container (width < 13.625rem) {
            flex-wrap: wrap;
            row-gap: 0;
        }

        /* Markers add up to 3rem (two 16px icons and two 8px gaps), so the name gives way down to
           3.5ch (2.4rem): 2.4 + 1.75 + 0.75 + 3 + 5.25 = 13.15rem, which still fits. */
        &.status-header--marked :global(.status-author__name) {
            width: 3.5ch;
        }
    }

    /* The markers and the time, which stay together. */
    .status-header__end {
        display: flex;
        flex: none;
        align-items: center;
        gap: var(--space-2);
        /* A date too long to share the line takes the next one, and wraps if wider than the row. */
        max-width: 100%;
        margin-inline-start: auto;
    }

    .status-header__edited::after,
    .status-header__link:any-link::after {
        --start: var(
            --status-header-area-start,
            min(0px, calc((100% - var(--size-target)) / 2))
        );

        inset-block: var(--start) min(0px, calc(100% - var(--size-target) - var(--start)));
    }

    .status-header__edited {
        position: relative;
        display: flex;
        flex: none;
        border-radius: var(--radius-sm);
        color: var(--muted);
        transition: color var(--duration-fast) var(--ease-out);

        @media (hover: hover) {
            &:hover {
                color: var(--text);
            }
        }

        /* A target that ends halfway to the time, and has the rest towards the row's start. */
        &::after {
            content: "";
            position: absolute;
            inset-inline: calc(100% + var(--space-1) - var(--size-target))
                calc(-1 * var(--space-1));
        }
    }

    .status-header__link {
        min-width: 0;
        /* The underline's colour. */
        color: var(--muted);
        text-align: end;
        text-decoration: none;

        & :global(.relative-time) {
            white-space: normal;
        }

        &:any-link:hover,
        &:focus-visible {
            text-decoration: underline;
        }

        &:any-link::after {
            /* Not over the end of the name, which is on the line above. */
            @container (width < 13.625rem) {
                --start: 0px;
            }
        }
    }

    /* Wide enough for the area below, even at "1m". */
    .status-header__edited + .status-header__link:any-link {
        @media (pointer: coarse) {
            min-width: calc(var(--size-target) - var(--space-1) - var(--post-inset));
        }
    }

    /* Starts halfway to the pencil and has the rest towards the row's end, no further than the
       row's padding, past which the page would scroll. */
    .status-header__edited + .status-header__link:any-link::after {
        inset-inline: calc(-1 * var(--space-1))
            max(
            calc(-1 * var(--post-inset)),
            min(0px, calc(100% + var(--space-1) - var(--size-target)))
        );
    }
}
</style>
