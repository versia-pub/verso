{
  mkShellNoCC,
  deno,
  ffmpeg,
  nixfmt,
  playwright-browsers,
  postgresql_18,
  vips,
}:

mkShellNoCC {
  packages = [
    deno
    ffmpeg.bin
    nixfmt
    # mkShell would take the dev output, whose JIT headers pull in LLVM (2.4 GiB against 152 MiB).
    postgresql_18.out
    vips
  ];

  # Nix pins Deno, so its notices of new releases don't apply.
  env.DENO_NO_UPDATE_CHECK = "1";

  # The web frontend's end-to-end tests use these browsers, which Playwright can't download here,
  # and skip its check for the host libraries it expects.
  env.PLAYWRIGHT_BROWSERS_PATH = playwright-browsers;
  env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "1";
}
