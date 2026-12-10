/**
 * Seeds of posts with pictures, under warnings, or with custom emojis.
 * @module
 */
import { ensureEmoji } from "./media.ts";
import { followed, photo, type Seed, type Shape } from "./stage.ts";

/** What each post has: its pictures, whether they have alt text, and whether they are sensitive. */
const pictures: readonly {
    readonly text: string;
    readonly shapes: readonly Shape[];
    readonly alt?: boolean;
    readonly sensitive?: boolean;
}[] = [
    { text: "One wide picture, with alt text.", shapes: ["wide"], alt: true },
    { text: "Two pictures, tall and square, without alt text.", shapes: ["tall", "square"] },
    { text: "Three pictures.", shapes: ["wide", "tall", "square"], alt: true },
    { text: "Four pictures.", shapes: ["square", "wide", "tall", "wide"] },
    { text: "One tall picture.", shapes: ["tall"] },
    { text: "One square sensitive picture.", shapes: ["square"], sensitive: true },
];

const emojiPicture = (from: number) => ({
    width: 64,
    height: 64,
    from: [from, 140, 60] as const,
    to: [60, from, 220] as const,
});

/** The seeds of posts with media or emojis. */
export const mediaSeeds: readonly Seed[] = [
    {
        id: "pictures",
        label: "Pictures",
        run: async (stage) => {
            const ada = await followed(stage, "plain");

            for (const [n, post] of pictures.entries()) {
                const media = await Promise.all(
                    post.shapes.map((shape, i) =>
                        photo(
                            ada,
                            shape,
                            n + i,
                            post.alt ? `Picture ${i + 1}: a ${shape} fade` : undefined,
                        )
                    ),
                );

                await ada.client.statuses.post({
                    status: post.text,
                    media_ids: media.map((m) => m.id),
                    sensitive: post.sensitive,
                    visibility: "public",
                });
            }
        },
    },
    {
        id: "content-warnings",
        label: "Content warnings",
        run: async (stage) => {
            const emi = await followed(stage, "emoji");
            const media = await photo(emi, "wide", 2, "A purple and peach fade");

            await emi.client.statuses.post({
                status: "The text that waits behind the warning.\n\nIt has two paragraphs.",
                spoiler_text: "Spoilers for a film",
                visibility: "public",
            });
            await emi.client.statuses.post({
                status: "A picture behind a warning.",
                spoiler_text: "Bright colours",
                media_ids: [media.id],
                sensitive: true,
                visibility: "public",
            });
        },
    },
    {
        id: "custom-emojis",
        label: "Custom emojis",
        run: async (stage) => {
            const custom = await followed(stage, "custom");
            await ensureEmoji(custom.client, "seed_blob", emojiPicture(255));
            await ensureEmoji(custom.client, "seed_wave", emojiPicture(120));

            await custom.client.statuses.post({
                status:
                    "Custom emojis :seed_blob: in text :seed_wave: and :seed_blob::seed_wave: side by side.",
                visibility: "public",
            });
        },
    },
];
