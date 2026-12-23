import { assertEquals, assertFalse } from "@std/assert";
import { Account, CredentialAccount } from "./account.ts";
import { account } from "./testing.ts";

Deno.test("an account's profile details and decorations are required", () => {
    assertEquals(Account.parse(account), account);
    for (const key of ["pronouns", "birthday", "timezone", "avatar_overlays", "audio"]) {
        const without: Record<string, unknown> = { ...account };
        delete without[key];
        assertFalse(Account.safeParse(without).success, key);
    }
});

Deno.test("an account that moved shows the account it moved to", () => {
    const moved = { ...account, id: "2", moved: account };

    assertEquals(Account.parse(moved), moved);
    assertFalse(Account.safeParse({ ...account, moved: { id: "1" } }).success);
});

Deno.test("an account's own view adds its settings, role and permissions", () => {
    const own = {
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
        permissions: ["owner:account"],
    } satisfies CredentialAccount;

    assertEquals(CredentialAccount.parse(own), own);
    const { source: _, ...withoutSource } = own;
    const { role: __, ...withoutRole } = own;
    const { permissions: ___, ...withoutPermissions } = own;

    assertFalse(CredentialAccount.safeParse(withoutSource).success);
    assertFalse(CredentialAccount.safeParse(withoutRole).success);
    assertFalse(CredentialAccount.safeParse(withoutPermissions).success);
});

Deno.test("dates are as Mastodon sends them", () => {
    assertFalse(Account.safeParse({ ...account, created_at: "2026-01-31" }).success);
    assertFalse(
        Account.safeParse({ ...account, last_status_at: "2026-01-31T00:00:00Z" }).success,
    );
    assertEquals(
        Account.parse({ ...account, last_status_at: "2026-01-31" }).last_status_at,
        "2026-01-31",
    );
});
