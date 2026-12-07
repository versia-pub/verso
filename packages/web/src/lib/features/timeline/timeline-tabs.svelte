<script lang="ts">
import { page } from "$app/state";
import { useApp } from "../../ui/app-context.ts";

const app = useApp();

const tabs = $derived([
    ...(app.session.signedIn ? [{ href: "/", label: "Home" }] : []),
    { href: "/explore/local", label: "Local" },
    { href: "/explore/federated", label: "Federated" },
]);
</script>

<nav class="timeline-tabs" aria-label="Timelines">
    <ul class="timeline-tabs__list">
        {#each tabs as { href, label } (href)}
            <li>
                <a
                    {href}
                    class="timeline-tabs__tab"
                    aria-current={page.url.pathname === href ? "page" : undefined}
                >{label}</a>
            </li>
        {/each}
    </ul>
</nav>

<style>
@layer components {
    .timeline-tabs {
        margin-block-end: var(--space-5);
    }

    .timeline-tabs__list {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-1);
        margin: 0;
        padding: 0;
        list-style: none;
    }

    .timeline-tabs__tab {
        display: flex;
        align-items: center;
        min-height: 2.5rem;
        padding: 0 0.875rem;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--muted);
        font-weight: 600;
        text-decoration: none;

        &[aria-current="page"] {
            background: var(--soft);
            color: var(--text);
        }
    }
}
</style>
