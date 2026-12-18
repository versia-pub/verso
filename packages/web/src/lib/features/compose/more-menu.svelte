<script lang="ts">
import Ellipsis from "@lucide/svelte/icons/ellipsis";
import SmilePlus from "@lucide/svelte/icons/smile-plus";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import Checkbox from "../../ui/checkbox.svelte";
import { Menu, MenuContent } from "../../ui/menu/mod.ts";
import type { ComposerState } from "./composer-state.svelte.ts";
import { normaliseMarkdown } from "./editor/markdown.ts";
import { Languages } from "./languages.svelte.ts";
import { insertIcons } from "./insert-icons.ts";
import type { Insert } from "./inserts.ts";
import { fromLocalInput, SCHEDULE_LEAD_MS, toLocalInput } from "./schedule.ts";

type Props = {
    composer: ComposerState;
    /** The `anchor-name` of the emoji picker, which this button carries where the Emoji button is hidden. */
    emojiAnchor: string;
    /** The text blocks the post's field offers, which this menu lists where the footer has no room for their button. */
    blocks: readonly Insert[];
    /** Called with a block picked, to turn the cursor's line into it. */
    onBlock: (insert: Insert) => void;
    /** Called to open the emoji picker. */
    onEmoji: () => void;
};

let { composer, emojiAnchor, blocks, onBlock, onEmoji }: Props = $props();

const app = useApp();
const id = $props.id();

const draft = $derived(composer.draft);

/** Puts focus on the button. */
export const focus = (): void => button?.focus();

let button = $state<HTMLButtonElement>();
let earliest = $state("");

const current = $derived(draft.language ?? "");
const languages = new Languages({
    client: () => composer.client,
    current: () => current,
    accountLanguage: () => app.session.account?.source.language ?? "",
    instanceLanguages: () => app.instance?.languages ?? [],
    locale: navigator.language,
    onError: () => app.toasts.show("Couldn't load the languages.", "error"),
});

const onToggle = (event: ToggleEvent & { currentTarget: HTMLElement }): void => {
    if (event.newState !== "open") return;

    earliest = toLocalInput(new Date(Date.now() + SCHEDULE_LEAD_MS).toISOString());
    event.currentTarget.querySelector<HTMLElement>("input, select")?.focus();
    void languages.load();
};
</script>

<Menu role="dialog">
    {#snippet children(trigger)}
        <span class="more-menu__anchor" style:--more-emoji-anchor={emojiAnchor}>
            <Button
                variant="icon"
                {...trigger}
                {@attach (node) => void (button = node)}
                popovertarget={composer.posting ? undefined : trigger.popovertarget}
                aria-label="More options"
                aria-disabled={composer.posting}
            >
                <Ellipsis size={20} aria-hidden="true" />
            </Button>
        </span>

        <MenuContent
            placement="above"
            aria-label="More options"
            style="--popover-width: 20rem"
            ontoggle={onToggle}
        >
            <div class="more-menu">
                <div class="field">
                    <label class="field__label" for="{id}-schedule">Schedule for</label>
                    <input
                        id="{id}-schedule"
                        class="input"
                        type="datetime-local"
                        min={earliest}
                        value={draft.scheduledAt === null ? "" : toLocalInput(draft.scheduledAt)}
                        disabled={composer.posting}
                        onchange={(event) =>
                        composer.change({ scheduledAt: fromLocalInput(event.currentTarget.value) })}
                    />
                </div>
                <div class="field">
                    <label class="field__label" for="{id}-language">Language</label>
                    <select
                        id="{id}-language"
                        class="input"
                        disabled={composer.posting}
                        onchange={(event) =>
                        composer.change({ language: event.currentTarget.value || null })}
                    >
                        <option value="" selected={current === ""}>{languages.defaultLabel}</option>
                        {#if languages.choices.suggested.length > 0}
                            <optgroup label="Suggested">
                                {#each languages.choices.suggested as { code, name } (code)}
                                    <option value={code} selected={code === current}>{name}</option>
                                {/each}
                            </optgroup>
                        {/if}
                        {#if languages.choices.others.length > 0}
                            <optgroup label="All languages">
                                {#each languages.choices.others as { code, name } (code)}
                                    <option value={code} selected={code === current}>{name}</option>
                                {/each}
                            </optgroup>
                        {/if}
                    </select>
                </div>
                {#if blocks.length > 0}
                    <div class="field more-menu__blocks">
                        <span class="field__label" id="{id}-blocks">Text style</span>
                        <div class="more-menu__row" role="group" aria-labelledby="{id}-blocks">
                            {#each blocks as insert (insert.id)}
                                {@const Icon = insertIcons[insert.id]}
                                <Button
                                    variant="icon"
                                    aria-label={insert.label}
                                    aria-disabled={composer.posting}
                                    onclick={() => {
                                        if (!composer.posting) onBlock(insert);
                                    }}
                                >
                                    <Icon size={20} aria-hidden="true" />
                                </Button>
                            {/each}
                        </div>
                    </div>
                {/if}
                <button
                    type="button"
                    class="more-menu__emoji"
                    aria-disabled={composer.posting || composer.emoji.catalog === undefined}
                    onclick={() => {
                        if (!composer.posting && composer.emoji.catalog !== undefined) onEmoji();
                    }}
                >
                    <SmilePlus size={20} aria-hidden="true" />
                    Emoji
                </button>
                {#if draft.media.length > 0 && draft.spoiler === ""}
                    <Checkbox
                        checked={draft.sensitive}
                        disabled={composer.posting}
                        onChange={(sensitive) => composer.change({ sensitive })}
                    >
                        Hide media behind a warning
                    </Checkbox>
                {/if}
                <Checkbox
                    checked={draft.markdownMode}
                    disabled={composer.posting}
                    onChange={(markdownMode) =>
                    composer.change(
                        markdownMode ? { markdownMode } : { markdownMode, text: normaliseMarkdown(draft.text) },
                    )}
                >
                    Write in Markdown
                </Checkbox>
            </div>
        </MenuContent>
    {/snippet}
</Menu>

<style>
@layer components {
    .more-menu {
        display: grid;
        gap: var(--space-3);
        padding: var(--space-2) var(--space-3);
    }

    .more-menu__blocks {
        display: none;

        @media (width < 26em) {
            display: grid;
        }
    }

    .more-menu__row {
        display: flex;
        gap: var(--space-1);
    }

    .more-menu__emoji {
        display: none;
        align-items: center;
        gap: var(--space-2);
        min-block-size: var(--size-target);
        padding-inline: var(--space-3);
        border-radius: var(--radius-md);
        color: var(--text);
        font: inherit;

        @media (width < 22.5em) {
            display: flex;
        }

        @media (hover: hover) {
            &:not([aria-disabled="true"]):hover {
                background: var(--soft);
            }
        }
    }

    .more-menu__anchor {
        display: flex;
    }

    /* The footer hides its Emoji button here, so the emoji picker opens beside this one. */
    @media (width < 22.5em) {
        .more-menu__anchor {
            anchor-name: var(--more-emoji-anchor);
        }
    }
}
</style>
