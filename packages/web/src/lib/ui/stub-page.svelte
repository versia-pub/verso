<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import { usePageTopBar } from "../app/page-top-bar.svelte.ts";
import Sheet from "./sheet.svelte";

type Props = HTMLAttributes<HTMLElement> & {
    /** The page's name, which is its heading and its tab's title. */
    title: string;
};

let { title, ...rest }: Props = $props();

usePageTopBar(() => ({ title, back: null }));
</script>

<svelte:head>
    <title>{title} - Verso</title>
</svelte:head>

<Sheet {...rest} {title}>
    <p>This page isn't built yet.</p>
</Sheet>
