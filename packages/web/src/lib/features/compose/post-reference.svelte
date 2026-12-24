<script lang="ts">
import type { Snippet } from "svelte";
import type { Status } from "../../api/mod.ts";
import { postSentence } from "./reply-excerpt.ts";

type Props = {
    /** What the sentence starts with, like "Quoting". */
    opening: string;
    status: Status;
    /** The author's full handle, for a sentence that has to identify them. */
    handle?: string;
    /** The id of the sentence, for what it describes. */
    id?: string;
    /** The post as it is shown. */
    children: Snippet;
};

let { opening, status, handle, id, children }: Props = $props();
</script>

<!-- `inert` hides the post from screen readers too, so this says what it shows. -->
<p class="visually-hidden" {id}>{postSentence(opening, status, handle)}</p>
<!-- Following a link in the post would leave the form. -->
<div inert>
    {@render children()}
</div>
