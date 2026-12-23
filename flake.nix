{
  description = "Verso: a federated social server implementing Versia 0.7";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs =
    { self, nixpkgs }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      # `nix fmt` passes no paths, so use the treefmt wrapper that formats the whole tree.
      formatter = forAllSystems (pkgs: pkgs.nixfmt-tree);

      packages = forAllSystems (pkgs: rec {
        deps = pkgs.callPackage ./nix/deps.nix { };
        linked-deps = pkgs.callPackage ./nix/linked-deps.nix { inherit deps; };
        vips = pkgs.callPackage ./nix/vips.nix { };
        ffmpeg = pkgs.callPackage ./nix/ffmpeg.nix { };
        default = pkgs.callPackage ./nix/package.nix {
          inherit ffmpeg linked-deps vips;
          esbuild = pkgs.callPackage ./nix/esbuild.nix { };
        };
        image = pkgs.callPackage ./nix/image.nix { verso = default; };
        playwright-browsers = pkgs.callPackage ./nix/playwright.nix { };
      });

      nixosModules.default = import ./nix/module.nix self;

      apps = forAllSystems (pkgs: import ./nix/apps.nix { inherit pkgs; });

      devShells = forAllSystems (pkgs: {
        default = pkgs.callPackage ./nix/devshell.nix {
          inherit (self.packages.${pkgs.stdenv.hostPlatform.system}) ffmpeg playwright-browsers vips;
        };
      });

      checks = forAllSystems (
        pkgs:
        import ./nix/checks.nix {
          inherit pkgs;
          src = self;
          module = self.nixosModules.default;
          inherit (self.packages.${pkgs.stdenv.hostPlatform.system})
            deps
            ffmpeg
            linked-deps
            image
            playwright-browsers
            vips
            ;
        }
      );
    };
}
