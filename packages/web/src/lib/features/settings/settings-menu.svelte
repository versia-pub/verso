<script lang="ts">
import { page } from "$app/state";
import { cardSections, groupSections, sectionIdOf } from "../../routes/settings.ts";
import { useApp } from "../../ui/app-context.ts";
import NavIcon from "../../ui/nav-icon.svelte";
import { sectionsFor } from "./visible-sections.ts";

const app = useApp();

const sections = $derived(sectionsFor(app));
const groups = $derived(groupSections(sections));
// The settings page keeps the address on the section in view, and `/settings` is its first.
const current = $derived(
    sectionIdOf(page.url.pathname) ?? cardSections(sections)[0]?.id,
);
const role = $derived(app.session.account?.role.name ?? "");
</script>

<a class="side-nav__link" href="/">
    <NavIcon icon="chevron-left" />
    Back to Home
</a>
<p class="settings-menu__title">Settings</p>

{#each groups as group (group.id)}
    <section
    class="settings-menu__group"
    aria-labelledby={group.label === undefined ? undefined : `settings-menu-${group.id}`}
>
        {#if group.label !== undefined}
            <h2 class="settings-menu__heading" id="settings-menu-{group.id}">{group.label}</h2>
        {/if}
        <ul class="settings-menu__list">
            {#each group.sections as section (section.id)}
                <li>
                    <a
                        class="side-nav__link"
                        href={section.href ?? `/settings/${section.id}`}
                        aria-current={section.href === undefined && section.id === current
                            ? "location"
                            : undefined}
                    >
                        <NavIcon icon={section.icon} />
                        {section.label}
                    </a>
                </li>
            {/each}
        </ul>
        {#if group.id === "instance" && role !== ""}
            <p class="settings-menu__note">
                Shown because your role, {role}, allows them.
            </p>
        {/if}
    </section>
{/each}

<style>
@layer components {
    .settings-menu__title {
        margin: var(--space-2) 0 var(--space-3);
        padding-inline: var(--side-nav-inset);
        font-family: var(--font-display);
        font-size: var(--text-2xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
        line-height: var(--leading-tight);
    }

    .settings-menu__group {
        margin-block-start: var(--space-4);
    }

    .settings-menu__heading {
        margin: 0 0 var(--space-1);
        padding-inline: var(--side-nav-inset);
        color: var(--muted);
        font-family: var(--font-body);
        font-size: var(--text-xs);
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
    }

    .settings-menu__list {
        display: grid;
        gap: var(--space-1);
    }

    .settings-menu__note {
        margin: var(--space-2) 0 0;
        padding-inline: var(--side-nav-inset);
        color: var(--muted);
        font-size: var(--text-xs);
    }
}
</style>
