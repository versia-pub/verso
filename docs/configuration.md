# Configuration

Verso reads one TOML file, `config.toml` by default, or the path given with `--config`.
[`config.example.toml`](config.example.toml) lists every setting, with its default and what it does.
[Configuring](admin/configuring.md) is the guide for admins; this page is about the code.

The code is in [`app/config/config.ts`](../app/config/config.ts), with the larger sections in
[`app/config/config_sections.ts`](../app/config/config_sections.ts).

## Reading it

```text
config.toml
  │  parse the TOML
  ▼
fill in ${env:…} and ${file:…} references (config/interpolate.ts)
  │
  ▼
Config.safeParse: a Zod schema, with every default
  │  unknown keys? wrong types? development-only settings in production?
  │
  ├── any problem ──► print every problem, with where it is, and exit 1
  ▼
Config, read by every command before it does anything
```

Every section is a `z.strictObject`, so unknown keys are errors and a typo stops Verso from
starting. Every setting has a default except `domain`, `database` and `[media] storage`, so a config
can be short, though nobody can log in without an issuer.

`mode = "development"` allows the development-only settings: `[http] origin`, `[auth] dev_login` and
`[federation] allow_internal_addresses`. In production they're errors.

Some settings are checked together in `superRefine`. For example, `origin` must be on `domain` or on
`localhost`, and use https, or http on localhost, so browsers keep the login cookie. Things that can
only be checked by trying are checked at startup: that the file store is writable, that vips is new
enough, and that ffmpeg has libx264. See [Media](media.md).

## Secrets

[`app/config/interpolate.ts`](../app/config/interpolate.ts) fills in `${env:…}` and `${file:…}`
references before the schema sees the config. Only strings are filled in, so numbers such as
`http.port` can't come from a reference. What a reference reads isn't searched for more references,
and errors say where the reference is, never what it read.

## How settings reach the code

The config is read once, in [`app/main.ts`](../app/main.ts), and passed down. Nothing reads it
again, and nothing reads environment variables except through the config's `${env:…}` references.

| What                                                      | Gets the config through                       |
| --------------------------------------------------------- | --------------------------------------------- |
| services, routes and views                                | `ctx.settings`, from `settingsOf`             |
| adapters, such as the file store                          | `contextFor` in [`app/run.ts`](../app/run.ts) |
| the HTTP app: rate limits, trusted proxies, metrics token | `createApp`'s options, in `run.ts`            |

`ctx.settings` is a [`Settings`](../app/config/settings.ts). It has the config sections that routes
and views read under their config names, such as `limits` and `search`, and values in the units the
code uses, such as `deliveryMs` for `[federation] delivery_hours`. `routes(ctx.settings)` hands each
module the sections it needs, and views read `ctx.settings` as they render. Tests start from
`defaultSettings` and only change what they test. To add a setting, see
[Adding a config option](guides/adding-a-config-option.md).

## NixOS

The NixOS module, in [`nix/module.nix`](../nix/module.nix), writes `services.verso.settings` as
`config.toml`, and passes `services.verso.credentials` as systemd credentials.
[Installing](admin/installing.md#on-nixos) covers using it.

Its assertions refuse an issuer's client secret, an S3 secret key or a database password written
directly in `settings`, since they'd end up in the Nix store. The `nixos-module-secrets` check tests
them.

`verso-admin` runs `verso admin …` in a short-lived `systemd-run` unit, with the service's dynamic
user and config. The unit's credentials are bound to `/run/credentials/verso.service/`, so the
config's references work unchanged.

## Tests

[`app/config/config.test.ts`](../app/config/config.test.ts) checks that `config.example.toml` parses
and that its commented-out permissions match the defaults, so the example can't fall behind the
schema. It also tests each rule. `parseConfig` takes its environment and files as `sources`, so
tests don't touch the real ones.
