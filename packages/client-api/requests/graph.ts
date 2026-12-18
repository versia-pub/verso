import { z } from "zod";

/**
 * The body of a request that blocks a domain.
 * @see https://docs.joinmastodon.org/methods/domain_blocks/#block
 */
export const DomainBlockCreate = z.object({
    domain: z.string().meta({ description: "Domain to block." }),
});

/**
 * The body of a request that unblocks a domain.
 * @see https://docs.joinmastodon.org/methods/domain_blocks/#unblock
 */
export const DomainBlockRemove = z.object({
    domain: z.string().meta({ description: "Domain to unblock." }),
});
