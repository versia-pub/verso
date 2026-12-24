/**
 * The example and tips the media editor gives for a description, by the media's type.
 * @module
 */

/** What helps to describe one kind of media. */
export type MediaHelp = {
    /** An example description. */
    readonly placeholder: string;
    readonly tips: readonly string[];
};

const first = "Start with the most important thing.";

const picture: MediaHelp = {
    placeholder: "A black cat asleep on a windowsill",
    tips: [
        first,
        "Copy any text in the image word for word.",
        "Skip “image of”. Screen readers say it.",
        "Mention colour or mood when it matters.",
    ],
};

const help: Readonly<Record<string, MediaHelp>> = {
    image: picture,
    gifv: picture,
    video: {
        placeholder: "A dog runs into the sea and shakes itself dry",
        tips: [
            first,
            "Say what happens, in order.",
            "Copy any text on screen word for word.",
            "Mention speech and sounds that matter.",
        ],
    },
    audio: {
        placeholder: "Rain on a tin roof",
        tips: [first, "Say who speaks and what about.", "Mention music and sounds that matter."],
    },
};

const file: MediaHelp = {
    placeholder: "The minutes of the April meeting",
    tips: [first, "Say what kind of file it is and what is in it."],
};

/** The help for media of `type`, or for a file when the type is another one. */
export const mediaHelp = (type: string): MediaHelp => help[type] ?? file;
