<script lang="ts">
import { page } from "$app/state";
import { cardSections, groupSections, sectionIdOf } from "../../routes/settings.ts";
import { useApp } from "../../ui/app-context.ts";
import { iconTitle } from "../../ui/icon-column.ts";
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

<a class="side-nav__link" href="/" title={iconTitle("Back to Home")}>
    <NavIcon icon="arrow-left" />
    <span class="visually-hidden-icons">Back to Home</span>
</a>
<p class="settings-menu__title visually-hidden-icons">Settings</p>

{#each groups as group (group.id)}
    <section
    class="settings-menu__group"
    aria-labelledby={group.label === undefined ? undefined : `settings-menu-${group.id}`}
>
        {#if group.label !== undefined}
            <h2 class="settings-menu__heading group-label visually-hidden-icons" id="settings-menu-{group.id}">{group.label}</h2>
        {/if}
        <ul class="settings-menu__list">
            {#each group.sections as section (section.id)}
                <li>
                    <a
                        class="side-nav__link"
                        href={section.href ?? `/settings/${section.id}`}
                        title={iconTitle(section.label)}
                        aria-current={section.href === undefined && section.id === current
                            ? "location"
                            : undefined}
                    >
                        <NavIcon icon={section.icon} />
                        <span class="visually-hidden-icons">{section.label}</span>
                    </a>
                </li>
            {/each}
        </ul>
        {#if group.id === "instance" && role !== ""}
            <p class="settings-menu__note visually-hidden-icons">
                Shown because your role, {role}, allows them.
            </p>
        {/if}
    </section>
{/each}

<style>
@layer components {
    /* These start where the links' words do. */
    .settings-menu__title,
    .settings-menu__heading,
    .settings-menu__note {
        padding-inline: calc(var(--side-nav-inset) + var(--side-nav-lead) + var(--space-2))
            var(--side-nav-inset);
    }

    .settings-menu__title {
        margin: var(--space-2) 0 var(--space-3);
    }

    .settings-menu__group {
        /* Holds the visually hidden words, which are absolute, inside the scrolling list. */
        position: relative;
        margin-block-start: var(--space-4);
    }

    .settings-menu__heading {
        margin: 0 0 var(--space-1);
    }

    .settings-menu__list {
        display: grid;
        gap: var(--space-1);
    }

    .settings-menu__note {
        margin: var(--space-2) 0 0;
        color: var(--muted);
    }

    /* The hidden words, as the padding above would beat the hidden class's. */
    @media (43.75em <= width < 61.25em) {
        .settings-menu__title,
        .settings-menu__heading,
        .settings-menu__note {
            padding-inline: 0;
        }
    }
}
</style>
