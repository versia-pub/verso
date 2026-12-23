import denoConfig from "../deno.json" with { type: "json" };
import { assertEquals } from "@std/assert";
import { defaultSettings } from "./config/settings.ts";
import { createTestContext } from "./testing/context.ts";
import { createTestApp } from "./testing/app.ts";
import { routes } from "./routes.ts";

const fetchDocument = async (name?: string) => {
    await using test = await createTestContext({
        settings: { instance: { ...defaultSettings.instance, name } },
    });
    const app = createTestApp(test.ctx, routes(test.ctx.settings), { checkResponses: true });

    const response = await app.request("/openapi.json");
    return { status: response.status, body: await response.json() };
};

Deno.test("the API is described by an OpenAPI document, titled with the instance's name", async () => {
    const { status, body } = await fetchDocument();
    assertEquals(status, 200);
    assertEquals(body.info, { title: "social.example", version: denoConfig.version });
    assertEquals(Object.keys(body.paths["/openapi.json"]), ["get"]);
    assertEquals(Object.keys(body.paths["/api/v1/accounts/{id}"]), ["get"]);

    assertEquals((await fetchDocument("Example")).body.info.title, "Example");
});

Deno.test("a user that moved may only call the migration, settings and streaming routes", () => {
    const allowed = routes(defaultSettings)
        .filter((route) => route.auth?.whileMoved)
        .map((route) => `${route.method} ${route.path}`)
        .sort();

    assertEquals(allowed, [
        "DELETE /api/v1/migration/move",
        "DELETE /api/v1/migration/previous",
        "DELETE /api/v1/profile/audio",
        "DELETE /api/v1/profile/avatar",
        "DELETE /api/v1/profile/avatar_mask",
        "DELETE /api/v1/profile/avatar_overlays",
        "DELETE /api/v1/profile/background",
        "DELETE /api/v1/profile/header",
        "GET /api/v1/accounts/verify_credentials",
        "GET /api/v1/migration",
        "GET /api/v1/preferences",
        "GET /api/v1/profile",
        "GET /api/v1/streaming",
        "GET /api/v1/web_preferences",
        "PATCH /api/v1/accounts/update_credentials",
        "PATCH /api/v1/profile",
        "POST /api/v1/migration/move",
        "PUT /api/v1/migration/previous",
        "PUT /api/v1/web_preferences",
    ]);
});
