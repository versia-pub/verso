<script lang="ts">
import type { Snippet } from "svelte";
import { page } from "$app/state";
import ProfilePage from "../../../lib/features/profile/profile-page.svelte";
import { sideOfRoute, tabOfRoute } from "../../../lib/features/profile/tabs.ts";

let { children }: { children: Snippet } = $props();
</script>

<!-- The pages are empty: the profile shows the tab or follow list, and stays while it changes. -->
<ProfilePage
    acct={page.params.acct ?? ""}
    tab={tabOfRoute(page.route.id)}
    side={sideOfRoute(page.route.id)}
/>
{@render children()}
