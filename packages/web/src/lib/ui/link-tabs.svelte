<script lang="ts">
import { page } from "$app/state";

type Props = {
    /** `count` is shown after the label when above 0, and a screen reader reads it as pending. */
    tabs: readonly { href: string; label: string; count?: number }[];
    /** The nav's accessible name. */
    label: string;
    /** The href of the current tab, when the path doesn't say. */
    current?: string;
};

let { tabs, label, current }: Props = $props();
</script>

<nav class="link-tabs" aria-label={label}>
    <ul class="link-tabs__list">
        {#each tabs as { href, label, count } (href)}
            <li>
                <a
                    {href}
                    class="link-tabs__tab"
                    aria-current={(current ?? page.url.pathname) === href ? "page" : undefined}
                >{label}{#if count !== undefined && count > 0}<span aria-hidden="true">&nbsp;· {count}</span><span class="visually-hidden">{count} pending</span>{/if}</a>
            </li>
        {/each}
    </ul>
</nav>

<style>
@layer components {
    .link-tabs {
        margin-block-end: var(--space-5);
    }

    .link-tabs__list {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-1);
        margin: 0;
        padding: 0;
        list-style: none;
    }

    .link-tabs__tab {
        display: flex;
        align-items: center;
        min-height: 2.75rem;
        padding: 0 0.875rem;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--muted);
        font-weight: 600;
        text-decoration: none;
        transition: background-color var(--duration-fast) var(--ease-out);

        &[aria-current="page"] {
            background: var(--soft);
            color: var(--text);
        }
    }

    @media (hover: hover) {
        .link-tabs__tab:not([aria-current="page"]):hover {
            background: var(--soft);
            color: var(--text);
        }
    }

    @media (width < 43.75em) {
        .link-tabs {
            margin-block-end: var(--space-2);
        }
    }
}
</style>
