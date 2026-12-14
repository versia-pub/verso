/**
 * Seeds of profiles with pictures behind them.
 * @module
 */
import type { Colour } from "./picture.ts";
import { makePicture } from "./picture.ts";
import type { Seed } from "./stage.ts";

const background = (from: Colour, to: Colour): Blob =>
    makePicture({ width: 1280, height: 720, from, to });

const header = (from: Colour, to: Colour): Blob =>
    makePicture({ width: 1500, height: 500, from, to });

const plainBio = [
    "Hello, I am Ada, and this is a bio that runs over several paragraphs.",
    "I write about gardens, trains and small tools. More at https://example.com/ada and in " +
    "#gardening threads, often with @seed_long_02 and :seed_blob: nearby.",
    "Line one of a poem\nline two of a poem\nline three of a poem",
    "Replies are slow. Thank you for your patience.",
].join("\n\n");

const plainFields = [
    { name: "Pronouns", value: "she/her" },
    { name: "Website", value: "https://example.com/ada" },
    {
        name: "Currently reading",
        value: "An unreasonably long title that goes on and on, with a subtitle that does too, " +
            "so that the value has to wrap over several lines in a narrow column",
    },
    { name: "Fave 🌱", value: "Ferns 🌿" },
    { name: "Elsewhere", value: "https://example.org/@ada" },
];

export const profileSeeds: readonly Seed[] = [
    {
        id: "backgrounds",
        label: "Profile backgrounds",
        run: async (stage) => {
            // Making the member makes the emoji the bio uses.
            await stage.cast.member("custom");
            const plain = await stage.cast.member("plain");
            const emoji = await stage.cast.member("emoji");
            const remote = await stage.remote.member("plain");

            await plain.client.accounts.updateCredentials({
                note: plainBio,
                fields_attributes: plainFields,
                header: header([30, 90, 200], [120, 220, 200]),
                background: background([250, 190, 60], [200, 60, 90]),
            });
            await emoji.client.accounts.updateCredentials({
                note: "Party time 🎉 with 👩🏽‍💻 and 🏳️‍🌈",
                fields_attributes: [{ name: "Mood", value: "😀" }],
                background: background([60, 200, 160], [30, 70, 160]),
            });
            await remote.client.accounts.updateCredentials({
                note: "A bio from another instance.\n\nSee https://example.net/remote #remote",
                fields_attributes: [
                    { name: "Home", value: "https://example.net/remote" },
                    { name: "Role", value: "Test person" },
                ],
                background: background([170, 90, 230], [250, 140, 120]),
            });
        },
    },
];
