import type { CredentialAccount } from "./mod.ts";
import { account } from "../../../../client-api/testing.ts";

/** An account's own view, as the server sends it, for tests. */
export const credentialAccount = (
    fields: Partial<CredentialAccount> = {},
): CredentialAccount => ({
    ...account,
    source: {
        note: "Hi",
        fields: account.fields,
        privacy: "public",
        sensitive: false,
        language: "",
        follow_requests_count: 0,
        hide_collections: false,
        discoverable: true,
        indexable: true,
        attribution_domains: [],
        quote_policy: "public",
    },
    role: {
        id: "-99",
        name: "",
        color: "",
        permissions: "0",
        highlighted: false,
        collection_limit: 0,
    },
    permissions: [],
    ...fields,
});
