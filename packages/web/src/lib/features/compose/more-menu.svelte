<script lang="ts">
import Ellipsis from "@lucide/svelte/icons/ellipsis";
import SmilePlus from "@lucide/svelte/icons/smile-plus";
import { useApp } from "../../ui/app-context.ts";
import Checkbox from "../../ui/checkbox.svelte";
import PopoverMenu from "../../ui/popover-menu.svelte";
import type { ComposerState } from "./composer-state.svelte.ts";
import { normaliseMarkdown } from "./editor/markdown.ts";
import { languageName, type LanguageOption, languageOptions, loadLanguages } from "./languages.ts";
import { fromLocalInput, SCHEDULE_LEAD_MS, toLocalInput } from "./schedule.ts";

type Props = {
    composer: ComposerState;
    /** The `anchor-name` of the emoji picker, which this button carries where the Emoji button is hidden. */
    emojiAnchor: string;
    /** Called to open the emoji picker. */
    onEmoji: () => void;
};

let { composer, emojiAnchor, onEmoji }: Props = $props();

const app = useApp();
const id = $props.id();
const menuId = `${id}-menu`;
const anchor = `--more-${id.replaceAll(/[^a-z0-9]/gi, "")}`;
const locale = navigator.language;

const draft = $derived(composer.draft);

/** Puts focus on the button. */
export const focus = (): void => button?.focus();

let button = $state<HTMLButtonElement>();
let open = $state(false);
let earliest = $state("");
let all = $state.raw<readonly LanguageOption[]>();
let loading = false;

const loadList = async (): Promise<void> => {
    const { client } = composer;
    if (all !== undefined || loading || client === undefined) return;

    loading = true;
    try {
        all = await loadLanguages(client.instance);
    } catch {
        app.toasts.show("Couldn't load the languages.", "error");
    } finally {
        loading = false;
    }
};

const accountLanguage = $derived(app.session.account?.source.language ?? "");
const current = $derived(draft.language ?? "");

// The draft's own language shows even before the list arrives, or when the list lacks it.
const languages = $derived.by(() => {
    const known = all ?? [];
    const list = current === "" || known.some(({ code }) => code === current)
        ? known
        : [...known, { code: current, name: current }];

    return languageOptions(
        list,
        [accountLanguage, ...app.instance?.languages ?? [], current],
        locale,
    );
});
const defaultLabel = $derived(
    accountLanguage === "" ? "Default" : `Default (${
        languageOptions(
            [{ code: accountLanguage, name: accountLanguage }],
            [accountLanguage],
            locale,
        ).suggested[0]?.name ?? accountLanguage
    })`,
);

const onToggle = (event: ToggleEvent & { currentTarget: HTMLElement }): void => {
    open = event.newState === "open";
    if (!open) return;

    earliest = toLocalInput(new Date(Date.now() + SCHEDULE_LEAD_MS).toISOString());
    event.currentTarget.querySelector<HTMLElement>("input, select")?.focus();
    void loadList();
};
</script>

<button
    bind:this={button}
    type="button"
    class="more-menu__button"
    popovertarget={composer.posting ? undefined : menuId}
    aria-haspopup="dialog"
    aria-expanded={open}
    aria-label="More options"
    aria-disabled={composer.posting}
    style:--more-anchor={anchor}
    style:--more-emoji-anchor={emojiAnchor}
>
    <Ellipsis size={20} aria-hidden="true" />
</button>

<PopoverMenu
    id={menuId}
    {anchor}
    placement="above"
    role="dialog"
    aria-label="More options"
    style="--popover-width: 20rem"
    ontoggle={onToggle}
>
    <div class="more-menu">
        <div class="more-menu__field">
            <label class="more-menu__label" for="{id}-schedule">Schedule for</label>
            <input
                id="{id}-schedule"
                class="more-menu__input"
                type="datetime-local"
                min={earliest}
                value={draft.scheduledAt === null ? "" : toLocalInput(draft.scheduledAt)}
                disabled={composer.posting}
                onchange={(event) =>
                composer.change({ scheduledAt: fromLocalInput(event.currentTarget.value) })}
            />
        </div>
        <div class="more-menu__field">
            <label class="more-menu__label" for="{id}-language">Language</label>
            <select
                id="{id}-language"
                class="more-menu__input"
                disabled={composer.posting}
                onchange={(event) =>
                composer.change({ language: event.currentTarget.value || null })}
            >
                <option value="" selected={current === ""}>{defaultLabel}</option>
                {#if languages.suggested.length > 0}
                    <optgroup label="Suggested">
                        {#each languages.suggested as { code, name } (code)}
                            <option value={code} selected={code === current}>{name}</option>
                        {/each}
                    </optgroup>
                {/if}
                {#if languages.others.length > 0}
                    <optgroup label="All languages">
                        {#each languages.others as { code, name } (code)}
                            <option value={code} selected={code === current}>{name}</option>
                        {/each}
                    </optgroup>
                {/if}
            </select>
        </div>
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
</PopoverMenu>

<style>
@layer components {
    .more-menu {
        display: grid;
        gap: var(--space-3);
        padding: var(--space-2) var(--space-3);
    }

    .more-menu__field {
        display: grid;
        gap: var(--space-1);
    }

    .more-menu__label {
        color: var(--muted);
        font-size: var(--text-meta);
        font-weight: 600;
    }

    .more-menu__input {
        box-sizing: border-box;
        inline-size: 100%;
        min-block-size: var(--size-target);
        padding-inline: var(--space-3);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        background: var(--surface);
        color: var(--text);
        font: inherit;
        font-size: var(--text-base);

        &:disabled {
            opacity: var(--opacity-disabled);
        }
    }

    .more-menu__emoji {
        display: none;
        align-items: center;
        gap: var(--space-2);
        min-block-size: var(--size-target);
        padding-inline: var(--space-3);
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--text);
        font: inherit;
        cursor: pointer;

        &[aria-disabled="true"] {
            opacity: var(--opacity-disabled);
            cursor: default;
        }

        @media (width < 22.5em) {
            display: flex;
        }

        @media (hover: hover) {
            &:not([aria-disabled="true"]):hover {
                background: var(--soft);
            }
        }
    }

    .more-menu__button {
        anchor-name: var(--more-anchor);
        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: center;
        width: var(--size-target);
        height: var(--size-target);
        padding: 0;
        border: 1px solid transparent;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--muted);
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:not([aria-disabled="true"]):active {
            scale: var(--scale-press);
        }

        &[aria-expanded="true"] {
            background: var(--accent-soft);
            color: var(--text);

            /* Forced colors drop the background, so the border shows the state there. */
            @media (forced-colors: active) {
                border-color: Highlight;
            }
        }

        &[aria-disabled="true"] {
            opacity: var(--opacity-disabled);
            cursor: default;
        }

        /* The footer hides its Emoji button here, so the emoji picker opens beside this one. */
        @media (width < 22.5em) {
            anchor-name: var(--more-anchor), var(--more-emoji-anchor);
        }
    }

    @media (hover: hover) {
        .more-menu__button:not([aria-disabled="true"], [aria-expanded="true"]):hover {
            background: var(--soft);
            color: var(--text);
        }
    }
}
</style>
