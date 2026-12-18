import { z } from "zod";

/**
 * The body of a request that features a hashtag on the profile.
 * @see https://docs.joinmastodon.org/methods/featured_tags/#feature
 */
export const FeaturedTagCreate = z.object({
    name: z.string().meta({
        description: "The hashtag to be featured, without the hash sign.",
    }),
});
