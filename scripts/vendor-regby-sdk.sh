#!/bin/sh
# Local testing only: builds regby-sdk, packs @regby/sdk and @regby/react into
# vendor/ (git-ignored) and installs those tarballs over the npm releases.
# A tarball is the exact file npm would serve, so the app runs what the next
# release will ship. `--no-save` leaves package.json and package-lock.json on
# the npm versions, so CI and the deploys never see a local build; `npm ci`
# puts the npm versions back here too.
#
# REGBY_SDK_DIR points at another checkout; default ../regby-sdk.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
sdk=${REGBY_SDK_DIR:-$root/../regby-sdk}

pnpm --dir "$sdk" build
mkdir -p "$root/vendor"
# After a version bump the old tarballs would match the globs below too.
rm -f "$root"/vendor/regby-*.tgz
pnpm --dir "$sdk/packages/sdk" pack --pack-destination "$root/vendor"
pnpm --dir "$sdk/packages/react" pack --pack-destination "$root/vendor"

cd "$root"
npm install --no-save --no-audit --no-fund ./vendor/regby-sdk-*.tgz ./vendor/regby-react-*.tgz
# Vite's prebundled deps would keep serving the build they were made from.
rm -rf node_modules/.vite
