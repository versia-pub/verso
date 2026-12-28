<!--
@component
Stands in for a page while the account or the instance couldn't be checked, with a check to run again.
-->
<script lang="ts">
import { useApp } from "./app-context.ts";
import ErrorState from "./error-state.svelte";
import { keepFocus } from "./keep-focus.ts";

type Props = {
    /** Like "Couldn't load posts." */
    message: string;
    /** Whether a screen reader is told as soon as it shows. Off inside a live region. */
    alert?: boolean;
};

let { message, alert }: Props = $props();

const app = useApp();
</script>

<ErrorState
    {message}
    {alert}
    busy={app.rechecking}
    onretry={() => app.recheck()}
    {@attach keepFocus(() => document.getElementById("main") ?? undefined)}
/>
