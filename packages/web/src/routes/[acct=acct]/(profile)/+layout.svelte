<script lang="ts">
import type { Snippet } from "svelte";
import { page } from "$app/state";
import ProfilePage from "../../../lib/features/profile/profile-page.svelte";
import { tabOfRoute } from "../../../lib/features/profile/tabs.ts";

let { children }: { children: Snippet } = $props();
</script>

<!-- The pages are empty: the profile shows the tab, and stays while the tab changes. -->
<ProfilePage acct={page.params.acct ?? ""} tab={tabOfRoute(page.route.id)} />
{@render children()}
