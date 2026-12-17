#!/bin/sh
# Builds regby-sdk and packs @regby/sdk and @regby/react into vendor/, which
# package.json installs from until the packages are on npm. A tarball is the
# exact file npm would serve, so the app runs what users of the SDK install.
# Then reinstalls them: npm pins a tarball by its hash in package-lock.json.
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
npm install --no-audit --no-fund ./vendor/regby-sdk-*.tgz ./vendor/regby-react-*.tgz
