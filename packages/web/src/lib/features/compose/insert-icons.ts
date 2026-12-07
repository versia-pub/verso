import ChartBar from "@lucide/svelte/icons/chart-bar";
import Heading2 from "@lucide/svelte/icons/heading-2";
import ImagePlus from "@lucide/svelte/icons/image-plus";
import List from "@lucide/svelte/icons/list";
import ListOrdered from "@lucide/svelte/icons/list-ordered";
import Quote from "@lucide/svelte/icons/quote";
import SquareCode from "@lucide/svelte/icons/square-code";
import type { Component } from "svelte";
import type { InsertId } from "./inserts.ts";

/** The icon of each insert, apart from `inserts.ts` so that stays free of Svelte components. */
export const insertIcons: Record<InsertId, Component<{ size?: number; "aria-hidden"?: "true" }>> = {
    heading: Heading2,
    bullet: List,
    ordered: ListOrdered,
    quote: Quote,
    code: SquareCode,
    poll: ChartBar,
    media: ImagePlus,
};
