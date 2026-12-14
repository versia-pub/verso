<script lang="ts">
import { page } from "$app/state";
import ProfilePage from "../../lib/features/profile/profile-page.svelte";
</script>

<ProfilePage acct={page.params.acct ?? ""} />
