<script lang="ts">
import LoaderCircle from "@lucide/svelte/icons/loader-circle";

type Props = { size: number };

let { size }: Props = $props();
</script>

<span class="spinner" aria-hidden="true"><LoaderCircle {size} /></span>

<style>
@layer components {
    .spinner {
        display: flex;
        animation: spinner-turn var(--duration-loop) linear infinite;
    }

    @keyframes spinner-turn {
        to {
            rotate: 1turn;
        }
    }
}
</style>
