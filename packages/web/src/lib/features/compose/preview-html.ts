/**
 * The HTML the server will likely render for a post's Markdown, to show it while it is sent.
 * @module
 */
import markdownIt from "markdown-it";
import { pattern } from "./count.ts";

// The server's options, not the editor's, which leaves out addresses and tables.
const md = markdownIt("default", { html: false, breaks: true, linkify: true }).disable("image");
const escape = md.utils.escapeHtml;

/** What the server writes on links. */
const linkAttributes = { rel: "nofollow noopener noreferrer", target: "_blank" };

/** `text` with its mentions and hashtags marked up, with no `href` as their pages aren't known. */
const socialHtml = (text: string): string => {
    let html = "";
    let from = 0;

    for (const match of text.matchAll(pattern)) {
        const { username, tag } = match.groups ?? {};
        if (!username && !tag) continue;

        html += escape(text.slice(from, match.index));
        html += username
            ? `<span class="h-card" translate="no"><a class="u-url mention">@<span>${
                escape(username)
            }</span></a></span>`
            : `<a class="mention hashtag" rel="tag">#<span>${escape(tag ?? "")}</span></a>`;
        from = match.index + match[0].length;
    }

    return html + escape(text.slice(from));
};

// Only web addresses are links, as on the server.
md.validateLink = (url) => /^https?:\/\//i.test(url);

md.core.ruler.push("social", (state) => {
    for (const block of state.tokens) {
        let links = 0;

        for (const token of block.children ?? []) {
            if (token.type === "link_open") links++;
            if (token.type === "link_close") links--;
            if (token.type !== "text" || links > 0) continue;

            token.type = "html_inline";
            token.content = socialHtml(token.content);
        }
    }
});

md.renderer.rules.link_open = (tokens, idx, options, _env, renderer) => {
    for (const [name, value] of Object.entries(linkAttributes)) tokens[idx].attrSet(name, value);

    return renderer.renderToken(tokens, idx, options);
};

// Paragraphs and line breaks with nothing between them, as the server writes them.
md.renderer.rules.paragraph_close = (tokens, idx, options, _env, renderer) =>
    renderer.renderToken(tokens, idx, options).trimEnd();
md.renderer.rules.softbreak = () => "<br>";
md.renderer.rules.hardbreak = () => "<br>";

/** The HTML of the Markdown `text`, as the server is likely to render it. */
export const previewHtml = (text: string): string => md.render(text).trim();
