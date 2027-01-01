<!--
@component
Puts a timeline's switcher in the phone's top bar, and has the search lead back to it. Draws nothing.
-->
<script lang="ts">
import { page } from "$app/state";
import { usePageTopBar } from "../../app/page-top-bar.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import { isTimeline, timelineName } from "../lists/names.ts";
import { searchAccess } from "../search/access.ts";
import { readState } from "./access.ts";

type Props = {
    /** The href of the timeline on the page. */
    current: string;
};

let { current }: Props = $props();

const app = useApp();

// Every timeline would show the same login prompt, so there is nothing to switch to.
const login = $derived(readState(app) === "login");
const label = $derived(timelineName(current, app.lists) ?? "");
const searches = $derived(searchAccess(app) === "ready");

usePageTopBar(() => login ? { title: label, back: null } : { timeline: current, search: searches });

// By the path, as `/` shows Local to visitors. It is already the next page's while this one leaves.
$effect(() => {
    const { pathname } = page.url;
    if (isTimeline(pathname)) app.search.timeline = pathname;
});
</script>
