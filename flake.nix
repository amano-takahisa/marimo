{
  description = "Development environment for marimo";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { nixpkgs, ... }:
    let
      inherit (nixpkgs) lib;
      # Use the native executable so Turbo can spawn pnpm without a shell.
      pnpmTargets = {
        x86_64-linux = {
          target = "linux-x64-musl";
          hash = "sha512-btZiZ2Ot0llKK1ndSfA5i3IRX7/S0VrmzseNH/BJ4c+Cady+S81H6vvU1zByggHMyqQhC8OgxO5PiIY7D9bH0Q==";
        };
        aarch64-linux = {
          target = "linux-arm64-musl";
          hash = "sha512-DRIe4yQkXBGA/PhVJdzlbnllxBdAtnMMvTVLLcGpsK5FvJz9kxD2Hyxtn68ovmNkVX06f6p45cQwfm3wx2jn1A==";
        };
        aarch64-darwin = {
          target = "darwin-arm64";
          hash = "sha512-tnrdUB8ecJoehuKKqi1YHCBVl61xtJ9XVGcx5EviC6fWO4DeGI8GtXrjvJxDBM3nuVjJeWistgsUp/N142x4sw==";
        };
      };
      package = lib.importJSON ./package.json;
    in
    {
      devShells = lib.mapAttrs (
        system:
        { target, hash }:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          pnpm = pkgs.stdenvNoCC.mkDerivation rec {
            pname = "pnpm";
            version = lib.removePrefix "pnpm@" package.packageManager;
            src = pkgs.fetchurl {
              url = "https://registry.npmjs.org/@pnpm/exe.${target}/-/exe.${target}-${version}.tgz";
              inherit hash;
            };
            installPhase = "install -Dm755 pnpm $out/bin/pnpm";
          };
        in
        {
          default = pkgs.mkShell {
            packages = [
              pnpm
              pkgs.nodejs_24
              pkgs.python313
              pkgs.uv
              pkgs.pixi
              pkgs.gnumake
              pkgs.pre-commit
              pkgs.git
            ];
            UV_PYTHON_PREFERENCE = "system";
            LD_LIBRARY_PATH = lib.optionalString pkgs.stdenv.hostPlatform.isLinux (
              lib.makeLibraryPath [
                pkgs.stdenv.cc.cc.lib
                pkgs.zlib
              ]
            );
          };
        }
      ) pnpmTargets;
    };
}
