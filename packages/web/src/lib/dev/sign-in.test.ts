import { assertEquals, assertRejects } from "@std/assert";
import { fakeInstance } from "../session/testing.ts";
import { createSignIn, SignInError, type Visit } from "./sign-in.ts";

const origin = "https://social.example";

const token = { body: { access_token: "tok", token_type: "Bearer", scope: "read", created_at: 0 } };

/**
 * An instance whose authorization ends at `form`, and whose callback ends at `back`, in which
 * `STATE` is the state the app sent. Every visit is added to `seen`.
 */
const instance = (
    options: { form?: string; back?: string; seen?: URL[]; delayMs?: number } = {},
): Visit => {
    let state = "";

    return async (url) => {
        options.seen?.push(url);
        await new Promise((resolve) => setTimeout(resolve, options.delayMs ?? 0));

        if (url.pathname === "/oauth/authorize") {
            state = url.searchParams.get("state") ?? "";

            return options.form ?? `${origin}/oauth/dev-login?state=S1`;
        }

        return origin + (options.back ?? "/oauth/web-callback?code=C1&state=STATE")
            .replace("STATE", state);
    };
};

Deno.test("signing in goes through the authorization and the callback and gives the token", async () => {
    const { fetch, seen: requests } = fakeInstance({ "POST /oauth/token": token });
    const seen: URL[] = [];
    const signIn = createSignIn({ origin, visit: instance({ seen }), fetch });

    const result = await signIn("seed_ada_01");

    assertEquals(result, "tok");
    assertEquals(seen[0].pathname, "/oauth/authorize");
    assertEquals(seen[0].searchParams.get("client_id"), "verso-web");
    assertEquals(seen[0].searchParams.get("redirect_uri"), `${origin}/oauth/web-callback`);
    assertEquals(seen[1].pathname, "/oauth/callback");
    assertEquals(seen[1].searchParams.get("state"), "S1");
    assertEquals(seen[1].searchParams.get("username"), "seed_ada_01");
    const exchange = new URLSearchParams(requests[0].body);
    assertEquals(exchange.get("code"), "C1");
    assertEquals(exchange.get("redirect_uri"), `${origin}/oauth/web-callback`);
    assertEquals((exchange.get("code_verifier") ?? "").length > 20, true);
});

Deno.test("sign-ins asked for together run one after another", async () => {
    const { fetch } = fakeInstance({ "POST /oauth/token": token });
    const seen: URL[] = [];
    const signIn = createSignIn({ origin, fetch, visit: instance({ seen, delayMs: 5 }) });

    await Promise.all([signIn("a_1"), signIn("b_2"), signIn("c_3")]);

    assertEquals(
        seen.map((url) => url.pathname + (url.searchParams.get("username") ?? "")),
        [
            "/oauth/authorize",
            "/oauth/callbacka_1",
            "/oauth/authorize",
            "/oauth/callbackb_2",
            "/oauth/authorize",
            "/oauth/callbackc_3",
        ],
    );
});

Deno.test("a sign-in that fails doesn't stop the next", async () => {
    const { fetch } = fakeInstance({ "POST /oauth/token": token });
    const good = instance();
    let calls = 0;
    const signIn = createSignIn({
        origin,
        fetch,
        visit: (url) =>
            url.pathname === "/oauth/authorize" && ++calls === 1
                ? Promise.resolve(`${origin}/elsewhere`)
                : good(url),
    });

    const first = signIn("a_1");
    const second = signIn("b_2");

    await assertRejects(() => first, SignInError);
    assertEquals(await second, "tok");
});

/** Signs in where the authorization ends at `form` and the callback at `back`. */
const failure = (form: string, back?: string): Promise<unknown> =>
    createSignIn({
        origin,
        fetch: fakeInstance({ "POST /oauth/token": token }).fetch,
        visit: instance({ form, back }),
    })("seed_ada_01");

Deno.test("signing in says when the instance asks to choose an issuer", async () => {
    await assertRejects(
        () => failure(`${origin}/oauth/authorize?response_type=code`),
        SignInError,
        "several issuers",
    );
});

Deno.test("signing in says when the development login is off", async () => {
    await assertRejects(
        () => failure("https://idp.example/login?state=S"),
        SignInError,
        "development login is off",
    );
});

Deno.test("signing in says when the form has no state", async () => {
    await assertRejects(() => failure(`${origin}/oauth/dev-login`), SignInError, "no state");
});

Deno.test("signing in reports the error the callback answers with", async () => {
    const form = `${origin}/oauth/dev-login?state=S`;

    await assertRejects(
        () =>
            failure(
                form,
                "/oauth/web-callback?error=access_denied&error_description=No+way&state=STATE",
            ),
        SignInError,
        "access_denied: No way",
    );
    await assertRejects(
        () => failure(form, "/oauth/web-callback?error=server_error&state=STATE"),
        SignInError,
        "server_error",
    );
});

Deno.test("signing in fails when the callback doesn't end at the app, or answers wrongly", async () => {
    const form = `${origin}/oauth/dev-login?state=S`;

    await assertRejects(
        () => failure(form, "/oauth/dev-login?state=S"),
        SignInError,
        "not the app",
    );
    await assertRejects(
        () => failure(form, "/oauth/web-callback?code=C&state=other"),
        SignInError,
        "isn't to this sign-in",
    );
    await assertRejects(
        () => failure(form, "/oauth/web-callback?state=STATE"),
        SignInError,
        "no code",
    );
});
