import type { Status } from "../../api/mod.ts";
import { emojifyHtml } from "./emoji.ts";

const CLASSED_LINK = /<a\s((?:[^>]*\s)?class="([^"]*)"[^>]*)>/g;

/** `html` with a direction on its mentions, so `dir="auto"` goes by the words of the writer. */
const directMentions = (html: string): string =>
    html.replace(CLASSED_LINK, (link, attributes: string, classes: string) => {
        const names = classes.split(/\s+/);

        // Other instances mark hashtags as mentions too, but those are words of the writer.
        return names.includes("mention") && !names.includes("hashtag")
            ? `<a dir="ltr" ${attributes}>`
            : link;
    });

/** The HTML to show for the text of a status. */
export const statusHtml = ({ content, emojis }: Pick<Status, "content" | "emojis">): string =>
    emojifyHtml(directMentions(content), emojis);
