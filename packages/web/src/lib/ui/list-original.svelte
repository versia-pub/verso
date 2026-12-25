<script lang="ts">
type Props = {
    /** The sentence that says what may be missing. */
    text: string;
    /** The original page. */
    href: string;
};

let { text, href }: Props = $props();
</script>

{text}<br />
<a {href} target="_blank" rel="noopener noreferrer">Browse the original</a>
