<script lang="ts">
import type { PreferenceKey, PreferenceValues, Scope } from "../../session/preferences/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import NumberStepper from "../../ui/number-stepper.svelte";
import SegmentedControl from "../../ui/segmented-control.svelte";
import SettingsRow from "../../ui/settings/settings-row.svelte";
import Switch from "../../ui/switch.svelte";
import SwatchPicker from "../../ui/swatch-picker.svelte";
import { accentSwatches, themeOptions } from "./appearance-options.ts";
import { keepInView } from "./keep-in-view.ts";

const app = useApp();
const { preferences } = app;

const theme = $derived(preferences.get("theme"));
const accent = $derived(preferences.get("accent"));
const textSize = $derived(preferences.get("textSize"));
const showBackgrounds = $derived(!preferences.get("hideBackgrounds"));

/** Makes `change` now, with a Retry if it fails. `id` names what it changes. */
const attempt = (id: string, change: () => void): void =>
    void app.toasts.act(async () => change(), { what: "change that setting", id });

const set = <K extends PreferenceKey>(key: K, value: PreferenceValues[K]): void =>
    attempt(key, () => preferences.set(key, value));

let textSizeInput: HTMLElement | undefined;

// The text size scales the page, so what is above the stepper reflows and moves it.
const setTextSize = (size: number): void => {
    if (textSizeInput === undefined) return set("textSize", size);

    void keepInView(textSizeInput, () => set("textSize", size));
};

/** The row's scope chip, which only an account's settings can move between devices. */
const scopeOf = (key: PreferenceKey): { scope?: Scope; onScopeChange?: (scope: Scope) => void } =>
    app.session.signedIn
        ? {
            scope: preferences.scope(key),
            onScopeChange: (scope) =>
                attempt(`${key}:scope`, () => preferences.setScope(key, scope)),
        }
        : {};
</script>

<SettingsRow
    label="Theme"
    description="System follows your device’s light or dark setting."
    stacked="narrow"
    {...scopeOf("theme")}
>
    {#snippet children(labelId, descriptionId)}
        <SegmentedControl
            name="theme"
            aria-labelledby={labelId}
            aria-describedby={descriptionId}
            options={themeOptions}
            value={theme}
            onChange={(value) => set("theme", value)}
        />
    {/snippet}
</SettingsRow>

<SettingsRow
    label="Accent colour"
    description="Used for buttons, highlights and your selection."
    stacked
    {...scopeOf("accent")}
>
    {#snippet children(labelId, descriptionId)}
        <SwatchPicker
            name="accent"
            aria-labelledby={labelId}
            aria-describedby={descriptionId}
            swatches={accentSwatches}
            value={accent}
            onChange={(hex) => set("accent", hex)}
        />
    {/snippet}
</SettingsRow>

<SettingsRow
    label="Text size"
    description="Scales posts and menus together."
    stacked="narrow"
    {...scopeOf("textSize")}
>
    {#snippet children(labelId, descriptionId)}
        <NumberStepper
            {@attach (node) => void (textSizeInput = node)}
            aria-labelledby={labelId}
            aria-describedby={descriptionId}
            value={textSize}
            min={12}
            max={24}
            unit="px"
            decreaseLabel="Decrease text size"
            increaseLabel="Increase text size"
            onChange={setTextSize}
        />
    {/snippet}
</SettingsRow>

<SettingsRow
    label="Show profile backgrounds"
    description="Shows the picture behind a profile."
    {...scopeOf("hideBackgrounds")}
>
    {#snippet children(labelId, descriptionId)}
        <Switch
            checked={showBackgrounds}
            aria-labelledby={labelId}
            aria-describedby={descriptionId}
            onChange={(checked) => set("hideBackgrounds", !checked)}
        />
    {/snippet}
</SettingsRow>
