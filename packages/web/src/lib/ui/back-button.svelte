<script lang="ts">
import type { HTMLButtonAttributes } from "svelte/elements";
import { backTakesHistory } from "../app/back.ts";
import Button from "./button.svelte";
import NavIcon from "./nav-icon.svelte";

type Props = Omit<HTMLButtonAttributes, "children" | "onclick"> & {
    href: string;
    /** The link's accessible name. */
    label: string;
    /** Whether it goes back in the history, when this app has an earlier entry. */
    history?: boolean;
    /** The arrow's width and height in pixels. */
    size: number;
};

let { href, label, history: takesHistory = false, size, ...rest }: Props = $props();

const goBack = (event: MouseEvent): void => {
    if (!takesHistory || !backTakesHistory(event, globalThis.navigation?.currentEntry?.index)) {
        return;
    }

    event.preventDefault();
    history.back();
};
</script>

<Button {...rest} variant="icon" {href} aria-label={label} onclick={goBack}>
    <NavIcon icon="arrow-left" {size} />
</Button>
