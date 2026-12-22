<script lang="ts">
import type { SettingsGroup, SettingsSection } from "../../routes/settings.ts";
import NavIcon from "../../ui/nav-icon.svelte";

type Props = {
    groups: readonly {
        readonly id: SettingsGroup;
        readonly label?: string;
        readonly sections: readonly SettingsSection[];
    }[];
    /** What a section is set to, in a few words. */
    summary: (id: string) => string | undefined;
};

let { groups, summary }: Props = $props();
</script>

<div class="settings-list">
    {#each groups as group (group.id)}
        <section
            aria-labelledby={group.label === undefined ? undefined : `settings-list-${group.id}`}
        >
            {#if group.label !== undefined}
                <h2 class="settings-list__heading" id="settings-list-{group.id}">{group.label}</h2>
            {/if}
            <ul class="settings-list__rows">
                {#each group.sections as section (section.id)}
                    {@const text = summary(section.id)}
                    <li>
                        <a class="settings-list__row" href={section.href ?? `/settings/${section.id}`}>
                            <span class="settings-list__tile"><NavIcon icon={section.icon} /></span>
                            <span class="settings-list__label">{section.label}</span>
                            {#if text !== undefined}
                                <span class="settings-list__summary">{text}</span>
                            {/if}
                            <NavIcon icon="chevron-right" size={18} />
                        </a>
                    </li>
                {/each}
            </ul>
        </section>
    {/each}
</div>

<style>
@layer components {
    .settings-list {
        display: grid;
        gap: var(--space-5);
        padding-inline: var(--space-4);
    }

    .settings-list__heading {
        margin: 0 0 var(--space-2);
        padding-inline: var(--space-3);
        color: var(--muted);
        font-family: var(--font-body);
        font-size: var(--text-xs);
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
    }

    .settings-list__rows {
        overflow: hidden;
        border: 1px solid var(--border);
        border-radius: var(--radius-lg);
        background: var(--surface);

        & > li + li {
            border-block-start: 1px solid var(--border);
        }

        /* Passes the corners on to the rows, whose focus ring follows them. */
        & > li:first-child {
            border-start-start-radius: inherit;
            border-start-end-radius: inherit;
        }

        & > li:last-child {
            border-end-start-radius: inherit;
            border-end-end-radius: inherit;
        }
    }

    .settings-list__row {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-height: 3.5rem;
        padding: var(--space-2) var(--space-3);
        border-radius: inherit;
        color: var(--text);
        text-decoration: none;
        transition: background-color var(--duration-fast) var(--ease-out);

        @media (hover: hover) {
            &:hover {
                background: var(--hover);
            }
        }

        &:active {
            background: var(--press);
        }

        /* Inset, since the rounded list clips anything outside its rows. */
        &:focus-visible {
            outline-offset: calc(-1 * var(--focus-width));
        }
    }

    .settings-list__tile {
        display: flex;
        flex: none;
        align-items: center;
        justify-content: center;
        width: 2rem;
        height: 2rem;
        border-radius: var(--radius-sm);
        background: var(--accent-soft);
    }

    .settings-list__label {
        flex: 1;
        min-width: 0;
        font-weight: 700;
    }

    .settings-list__summary {
        min-width: 0;
        color: var(--muted);
        font-size: var(--text-meta);
        text-align: end;
        overflow-wrap: anywhere;
    }

    @media (width >= 43.75em) {
        .settings-list {
            display: none;
        }
    }
}
</style>
