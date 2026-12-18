<script lang="ts">
import { page } from "$app/state";
import TabLabel from "./tab-label.svelte";
import "./tab.css";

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
                    class="tab"
                    aria-current={(current ?? page.url.pathname) === href ? "page" : undefined}
                ><TabLabel {label} {count} /></a>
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
    }

    @media (width < 43.75em) {
        .link-tabs {
            margin-block-end: var(--space-2);
        }
    }
}
</style>
