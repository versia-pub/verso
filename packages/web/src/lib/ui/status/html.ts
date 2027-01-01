import type { Status } from "../../api/mod.ts";
import { emojifyHtml } from "./emoji.ts";
import { TAG_PATTERN } from "./plain-text.ts";

const TAG = new RegExp(TAG_PATTERN, "g");
const TOKEN = new RegExp(`${TAG_PATTERN}|[^<]+`, "g");
const CLASS_ATTRIBUTE = /(\sclass=")([^"]*)"/;

// What may come before the first words of a post without ending its lead: the paragraph, the
// h-card wrapper of a mention and a line break.
const LEAD_TAG = /^<(?:p|span|br)[\s>/]|^<\/span\s*>/;

/** Whether `tag` opens a link to a mention. Other instances mark hashtags as mentions too. */
const isMention = (tag: string): boolean => {
    const names = CLASS_ATTRIBUTE.exec(tag)?.[2]?.split(/\s+/) ?? [];

    return names.includes("mention") && !names.includes("hashtag");
};

/**
 * `html` with a direction on its mentions, so `dir="auto"` goes by the words of the writer, and
 * the class `mention--lead` on those before the first words, which are the ones a reply opens with.
 */
const markMentions = (html: string): string => {
    let leading = true;
    let inMention = false;

    return html.replace(TOKEN, (token) => {
        if (!token.startsWith("<")) {
            if (!inMention && /\S/.test(token)) leading = false;

            return token;
        }

        if (/^<\/a\s*>/.test(token)) {
            inMention = false;

            return token;
        }

        if (/^<a[\s>]/.test(token)) {
            if (!isMention(token)) {
                leading = false;

                return token;
            }

            inMention = true;
            const directed = token.replace(/^<a\s/, '<a dir="ltr" ');

            return leading ? directed.replace(CLASS_ATTRIBUTE, '$1$2 mention--lead"') : directed;
        }

        if (!inMention && !LEAD_TAG.test(token)) leading = false;

        return token;
    });
};

// A whole link, from its opening tag to its end.
const LINK = /<a(?=[\s>])[\s\S]*?<\/a\s*>/g;

/** `html` without the mentions before its first words. */
export const withoutLeadMentions = (html: string): string =>
    markMentions(html).replace(
        LINK,
        (link) => CLASS_ATTRIBUTE.exec(link)?.[2].split(" ").includes("mention--lead") ? "" : link,
    );

/** `html` with its code blocks and tables in the tab order, since wide ones scroll sideways. */
const focusableScrollers = (html: string): string =>
    // Whole tags only, as a `<table` inside an attribute's value would end that attribute.
    html.replace(TAG, (tag) =>
        tag
            .replace(/^<pre(?=[\s>])/, '<pre tabindex="0" role="region" aria-label="Code"')
            .replace(/^<table(?=[\s>])/, '<table tabindex="0"'));

/** The HTML to show for the text of a status. */
export const statusHtml = ({ content, emojis }: Pick<Status, "content" | "emojis">): string =>
    emojifyHtml(focusableScrollers(markMentions(content)), emojis);
