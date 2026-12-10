/**
 * Seeds of posts that are only text.
 * @module
 */
import { followed, mentionOf, type Seed } from "./stage.ts";

const markdown = "text/markdown";

const headings = `# Heading one
## Heading two
### Heading three
#### Heading four
##### Heading five
###### Heading six

A paragraph with **bold**, *italic*, ~~strike~~, \`inline code\`, a [link](https://example.com/page),
and a #hashtag.
It has a line break, and a hard break  
after two spaces.

---

The rule above separates this from the end.`;

const lists = `1. First
2. Second
   1. Nested ordered
   2. Another
3. Third

- Apples
- Pears
  - Green
  - Yellow
    - Nested three deep
- Plums

> A quote that goes on for a while, to see how it wraps.
>
> > And a quote inside a quote.`;

const code = `\`\`\`ts
const aLongLine = "${"abcdefghij".repeat(20)}";
const short = 1;
\`\`\`

| Block | Mark |
| ----- | ---- |
| heading | **bold** |
| list | \`code\` |`;

const sentence =
    "Verso shows long posts folded, so the reader can skip what they don't care about. ";

const paragraph = (n: number): string =>
    `Paragraph ${n}. ${
        sentence.repeat(6)
    }Mixed in is some “quoted” text, an em dash — and an ellipsis…`;

const longWord = "Pneumonoultramicroscopicsilicovolcanoconiosis" + "x".repeat(160);
const longUrl = `https://example.com/${"a-very-long-path-segment/".repeat(14)}end?q=${
    "z".repeat(80)
}`;

/** The seeds of posts of text. */
export const textSeeds: readonly Seed[] = [
    {
        id: "blocks",
        label: "Blocks",
        run: async (stage) => {
            const ada = await followed(stage, "plain");

            for (const text of [headings, lists, code]) {
                await ada.client.statuses.post({
                    status: text,
                    content_type: markdown,
                    visibility: "public",
                });
            }
        },
    },
    {
        id: "long-text",
        label: "Long text",
        run: async (stage) => {
            const long = await followed(stage, "long");
            const post = (
                status: string,
                content_type: "text/plain" | "text/markdown" = markdown,
            ) => long.client.statuses.post({ status, content_type, visibility: "public" });

            await post([1, 2, 3, 4, 5, 6].map(paragraph).join("\n\n"));
            await post(`A very long word: ${longWord}\n\nAnd a very long address: ${longUrl}`);
            await post("😀🎉👩🏽‍💻🏳️‍🌈❤️", "text/plain");
        },
    },
    {
        id: "visibilities",
        label: "Visibilities",
        run: async (stage) => {
            const ada = await followed(stage, "plain");
            const post = (visibility: "unlisted" | "private" | "direct", status: string) =>
                ada.client.statuses.post({ status, visibility });

            await post("unlisted", "An unlisted post, which stays out of public timelines.");
            await post("private", "A followers-only post.\nOnly followers see this line.");
            await post("direct", `${mentionOf(stage)} a direct post, only for you.`);
        },
    },
];
