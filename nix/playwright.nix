{ lib, playwright-driver }:
let
  # The npm package drives browsers of its own revision, so the two must be the same release.
  pinned = lib.removePrefix "npm:@playwright/test@" (
    (builtins.fromJSON (builtins.readFile ../packages/web/deno.json)).imports."@playwright/test"
  );
in
if pinned == playwright-driver.version then
  # Only the headless shell, which the tests run in.
  playwright-driver.browsers.override {
    withChromium = false;
    withFirefox = false;
    withWebkit = false;
    withFfmpeg = false;
  }
else
  throw ''
    packages/web/deno.json pins @playwright/test ${pinned}, but nixpkgs' playwright-driver is ${playwright-driver.version}.
    Set the pin to ${playwright-driver.version} and run 'nix run .#update-hashes'.
  ''
