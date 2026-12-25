<script lang="ts">
import { type Component, untrack } from "svelte";
import { page } from "$app/state";
import { replaceState } from "$app/navigation";
import {
    type CardSectionId,
    cardSections,
    groupSections,
    sectionIdOf,
} from "../../routes/settings.ts";
import { useApp } from "../../ui/app-context.ts";
import { announce } from "../../ui/announce.svelte.ts";
import ListNotice from "../../ui/list-notice.svelte";
import SettingsSection from "../../ui/settings/settings-section.svelte";
import AppearanceSection from "./appearance-section.svelte";
import { SectionFollow } from "./section-follow.ts";
import { sectionSpy } from "./section-spy.ts";
import SettingsList from "./settings-list.svelte";
import { summaryOf } from "./summaries.ts";
import { saveFailedNotice, syncNotice } from "./sync-notice.ts";
import { sectionsFor } from "./visible-sections.ts";

/** What each section holds, by its id. */
const contents: Readonly<Record<CardSectionId, Component>> = { appearance: AppearanceSection };

const app = useApp();
const { preferences } = app;

const sections = $derived(sectionsFor(app));
const cards = $derived(cardSections(sections));
const sectionId = $derived(sectionIdOf(page.url.pathname));
const section = $derived(cards.find(({ id }) => id === sectionId));
const title = $derived(section?.label ?? "Settings");

const notice = $derived(syncNotice(preferences.status));
let retrying = $state(false);

const retry = async (): Promise<void> => {
    retrying = true;

    try {
        await preferences.retry();
    } finally {
        retrying = false;
    }
};

let previousNotice = untrack(() => notice);

// The notice appears with the page, so a screen reader is told only of one that comes later.
$effect(() => {
    if (notice !== undefined && notice !== previousNotice) announce(notice);
    previousNotice = notice;
});

const follow = new SectionFollow();
const narrow = (): boolean => matchMedia("(width < 43.75em)").matches;

// On phones one card shows at a time, so there is no scrolling past the others to follow.
const spy = sectionSpy((id) => {
    const address = narrow() ? undefined : follow.reported(id);

    if (address !== undefined) replaceState(`/settings/${address}`, {});
});

$effect(() => {
    const target = follow.navigated(sectionId);

    if (target !== undefined) document.getElementById(`settings-${target}`)?.scrollIntoView();
});
</script>

<svelte:window
    onwheel={() => follow.scrolled()}
    ontouchmove={() => follow.scrolled()}
    onkeydown={() => follow.scrolled()}
    onpointerdown={() => follow.scrolled()}
/>

<svelte:head>
    <title>{title} - Verso</title>
</svelte:head>

<div class="settings" class:settings--section={section !== undefined}>
    <h1 class="visually-hidden">{title}</h1>

    {#if notice !== undefined || retrying}
        <div class="settings__notice">
            {#if preferences.status === "error" || retrying}
                <ListNotice
                    tone="danger"
                    message={saveFailedNotice}
                    action={retrying ? "Trying again…" : "Try again"}
                    busy={retrying}
                    onaction={retry}
                />
            {:else if notice !== undefined}
                <ListNotice message={notice} />
            {/if}
        </div>
    {/if}

    {#if !app.session.loading && !app.session.signedIn}
        <p class="settings__note">Log in to keep your settings on every device.</p>
    {/if}

    <SettingsList groups={groupSections(sections)} summary={(id) => summaryOf(id, (key) => preferences.get(key))} />

    <div class="settings__cards">
        {#each cards as card (card.id)}
            {@const Content = contents[card.id]}
            <div class="settings__card" class:settings__card--current={card.id === section?.id}>
                <SettingsSection
                    {@attach spy}
                    id="settings-{card.id}"
                    data-section={card.id}
                    title={card.label}
                    icon={card.icon}
                >
                    <Content />
                </SettingsSection>
            </div>
        {/each}
    </div>
</div>

<style>
@layer components {
    .settings {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-4);
    }

    .settings__note {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .settings__cards {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-5);
    }

    @media (width < 43.75em) {
        .settings {
            gap: var(--space-3);
            padding-block-start: var(--space-4);
            padding-block-end: calc(var(--sheet-clearance, var(--space-4)) + var(--space-4));
        }

        .settings__note,
        .settings__notice {
            padding-inline: var(--space-4);
        }

        .settings__cards {
            gap: 0;
            padding-inline: var(--space-4);
        }

        /* A section is a page of its own on phones: the list, or one card. */
        .settings__card:not(.settings__card--current),
        .settings--section :global(.settings-list),
        .settings:not(.settings--section) .settings__cards {
            display: none;
        }
    }
}
</style>
