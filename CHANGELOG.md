# Changelog

All notable changes to this project are documented here.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versioning follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.1.1](https://github.com/ZenTenApp/regby-web/compare/v2.1.0...v2.1.1) (2026-12-25)


### Bug Fixes

* restore the original NIP-04 hint on the login screen ([789ee78](https://github.com/ZenTenApp/regby-web/commit/789ee784cbddbeb95976a0dbda6ad21198cf0dd9))

# [2.1.0](https://github.com/ZenTenApp/regby-web/compare/v2.0.0...v2.1.0) (2026-12-24)


### Bug Fixes

* keep an empty code box from shifting the pairs after it ([948dd8c](https://github.com/ZenTenApp/regby-web/commit/948dd8c9ff2cca3c5c62227212e8d0dac118ba7c))
* let the worker's warmup request be constructed ([0dc49d5](https://github.com/ZenTenApp/regby-web/commit/0dc49d5e2131a82640b7ae017bb2edb399d1d3cc))
* say what the relays see per envelope, and scan pushes for secrets ([1ec858d](https://github.com/ZenTenApp/regby-web/commit/1ec858d6d285067fd020afc63c7baaa9544755e3))


### Features

* automatic login with a NIP-07 signer or demo key, NIP-04/NIP-17 toggle ([cf10435](https://github.com/ZenTenApp/regby-web/commit/cf10435070b8ce3ee6e7203f7a5a8466fb4cf3fe))
* link the logo to regby.org ([0fb1827](https://github.com/ZenTenApp/regby-web/commit/0fb1827351c0841dd2d9bdd7a3f14273861b8c37))
* login per the new Figma, broker banner and dialog ([5bdd5d4](https://github.com/ZenTenApp/regby-web/commit/5bdd5d4393fad06d6ca885ced679b8feb9cc437f)), closes [#3166](https://github.com/ZenTenApp/regby-web/issues/3166) [#2FA161](https://github.com/ZenTenApp/regby-web/issues/2FA161) [#1C1C1](https://github.com/ZenTenApp/regby-web/issues/1C1C1)
* NIP-17 to dm3 as well, and a broker dialog that cannot be closed ([bfc8805](https://github.com/ZenTenApp/regby-web/commit/bfc8805caa280fa0c8d0b60bde26eb5ba314c06f))
* report broker key problems to Guardian ([6a33152](https://github.com/ZenTenApp/regby-web/commit/6a331526e8a471677c95f7a04ca12009a8cddf30))
* report from a throwaway key, one reporter per page ([0f9bf99](https://github.com/ZenTenApp/regby-web/commit/0f9bf99c586addea4a77aade12e96fdbbe74c155))
* take the broker's key from its published sources, 2 of 3 ([841ebe9](https://github.com/ZenTenApp/regby-web/commit/841ebe95ac9f442dd9e6275bf6614148ac608f38))
* warn when a broker source does not answer ([6283d58](https://github.com/ZenTenApp/regby-web/commit/6283d58aff035afcf92ebaf14218072deccaa3de))

# [2.0.0](https://github.com/ZenTenApp/regby-web/compare/v1.11.1...v2.0.0) (2026-12-16)


* feat!: log in with SSH as the zero card ([96adb90](https://github.com/ZenTenApp/regby-web/commit/96adb90f798e0c4fafa085ddd981ac6693eb6264))


### Features

* **customer:** filled Copy Content button and quiet Clear ([90f62fd](https://github.com/ZenTenApp/regby-web/commit/90f62fd0352e3ade86841594559303e9482a3c95))
* log in with one SSH passphrase that also names the wallet and Card ([efed82a](https://github.com/ZenTenApp/regby-web/commit/efed82a853b546a384cd55a9ad4466063523f924))
* **regby:** repeat the wrap's expiration on the NIP-17 message ([6ea14a7](https://github.com/ZenTenApp/regby-web/commit/6ea14a7b1bb29bab02aab6ad360b659c658accd4))
* **regby:** send requests as NIP-17 gift wraps when the signer can seal ([fc9c150](https://github.com/ZenTenApp/regby-web/commit/fc9c1506e9dc86dbdf98e859a68e5e98100fbba1))
* **regby:** wrap a sender copy of every NIP-17 request ([0504f2a](https://github.com/ZenTenApp/regby-web/commit/0504f2a7e9c5c2bd945cd4770e7e65eb6fc3717a))
* use the Figma refresh glyph on the generate buttons ([0e8136d](https://github.com/ZenTenApp/regby-web/commit/0e8136da14642ec26a2bf9a88febdbc4c3b3ab9f))


### BREAKING CHANGES

* every SSH user lands on a new npub, the zero card of
their key, instead of the Card named by their passphrase.

## [1.11.1](https://github.com/ZenTenApp/regby-web/compare/v1.11.0...v1.11.1) (2026-12-10)


### Bug Fixes

* cut a release so GitHub Pages deploys regby.org ([b48c545](https://github.com/ZenTenApp/regby-web/commit/b48c545d141edc4c4174e51381d43793dff3d067))

# [1.11.0](https://github.com/ZenTenApp/regby-web/compare/v1.10.1...v1.11.0) (2026-12-09)


### Bug Fixes

* read a bare regby_conflict, which names no customer ([50e61b4](https://github.com/ZenTenApp/regby-web/commit/50e61b4f4e73a9fab0fda878bfc85de734aec521))
* read a refused redeem as regby_code_already_redeemed ([2090584](https://github.com/ZenTenApp/regby-web/commit/20905849b3a9d3b771b995433324c6d545b831ef))


### Features

* carry the code only in its tag and warn on a code conflict ([791e866](https://github.com/ZenTenApp/regby-web/commit/791e866399bb02b9a714d743e21dffe7381df0b7))
* log in with one SSH passphrase that also names the wallet and Card ([bb3486b](https://github.com/ZenTenApp/regby-web/commit/bb3486b82449a12573f030cf158ee3f2a2066eb4))
* use the Figma refresh glyph on the generate buttons ([d63113e](https://github.com/ZenTenApp/regby-web/commit/d63113e658736533f9aeda4908a541ea82f52f81))

## [1.10.1](https://github.com/ZenTenApp/regby-web/compare/v1.10.0...v1.10.1) (2026-11-22)


### Bug Fixes

* stop the 2 px scroll on the customer screens ([c1ebe86](https://github.com/ZenTenApp/regby-web/commit/c1ebe863144a13af526712d332803acd831f22b1))

# [1.10.0](https://github.com/ZenTenApp/regby-web/compare/v1.9.0...v1.10.0) (2026-11-22)


### Features

* implement the Figma SSH login and redeem failure screens ([93b827b](https://github.com/ZenTenApp/regby-web/commit/93b827b536fb5a421fec659ab61f3cb715fec9bc))

# [1.9.0](https://github.com/ZenTenApp/regby-web/compare/v1.8.0...v1.9.0) (2026-11-10)


### Features

* load the SSH key by Paste or Upload and clear the clipboard ([1fd3666](https://github.com/ZenTenApp/regby-web/commit/1fd3666796ad061da316a420bdb00cf24b06c540))

# [1.8.0](https://github.com/ZenTenApp/regby-web/compare/v1.7.0...v1.8.0) (2026-11-06)


### Features

* show a single ReGBY wordmark and the new favicon ([152cfab](https://github.com/ZenTenApp/regby-web/commit/152cfab3d32146372f241b8cb2c6cec3ce44c14d))

# [1.7.0](https://github.com/ZenTenApp/regby-web/compare/v1.6.2...v1.7.0) (2026-11-03)


### Features

* move the subaccount to its own Card Label step ([0ca5970](https://github.com/ZenTenApp/regby-web/commit/0ca5970f4591507e76daa6004073dd3716070496))

## [1.6.2](https://github.com/ZenTenApp/regby-web/compare/v1.6.1...v1.6.2) (2026-10-30)


### Bug Fixes

* scroll fields above the mobile keyboard instead of shrinking the page ([07e8bbd](https://github.com/ZenTenApp/regby-web/commit/07e8bbd15f610c945bcc24c81e8e6e67eef51873))

## [1.6.1](https://github.com/ZenTenApp/regby-web/compare/v1.6.0...v1.6.1) (2026-10-30)


### Bug Fixes

* keep actions above the mobile keyboard and toggles on one row ([9be52a2](https://github.com/ZenTenApp/regby-web/commit/9be52a2cb69443ecdd1a597082d55817e1e07525))

# [1.6.0](https://github.com/ZenTenApp/regby-web/compare/v1.5.1...v1.6.0) (2026-10-28)


### Features

* framed redeemed-text panel and Paste button on customer screens ([5e52991](https://github.com/ZenTenApp/regby-web/commit/5e529914aa6a8ad0e142a5bbb3a643eb50891b32))

## [1.5.1](https://github.com/ZenTenApp/regby-web/compare/v1.5.0...v1.5.1) (2026-10-26)


### Bug Fixes

* keep the SSH passphrase out of spellcheck and autocorrect ([d76fcd2](https://github.com/ZenTenApp/regby-web/commit/d76fcd2cc37b6f0d43340098f7b233ebf2be6b15))

# [1.5.0](https://github.com/ZenTenApp/regby-web/compare/v1.4.0...v1.5.0) (2026-10-26)


### Features

* Figma redesign, two-step SSH login, no in-app scanner ([f9db01b](https://github.com/ZenTenApp/regby-web/commit/f9db01bad2fc2948766759d5c2309b354cd5633b))

# [1.4.0](https://github.com/ZenTenApp/regby-web/compare/v1.3.0...v1.4.0) (2026-10-22)


### Features

* fixed card size and higher page layout ([2c05333](https://github.com/ZenTenApp/regby-web/commit/2c05333c7758291ce51fac81abca9b3815463814))

# [1.3.0](https://github.com/ZenTenApp/regby-web/compare/v1.2.0...v1.3.0) (2026-10-22)


### Bug Fixes

* align code countdown with the broker clock ([596d28e](https://github.com/ZenTenApp/regby-web/commit/596d28ef3d2b5353962577cccfd164e877803358))


### Features

* SSH login subaccount and merchant as default role ([0b6da78](https://github.com/ZenTenApp/regby-web/commit/0b6da78d519b98d9d27475de249ea9704f6b32e1))

# [1.2.0](https://github.com/ZenTenApp/regby-web/compare/v1.1.0...v1.2.0) (2026-10-20)


### Features

* compact, mobile-friendly sizing ([1f5c4ac](https://github.com/ZenTenApp/regby-web/commit/1f5c4acc78aa927512831db10ad9cd4951718c2a))
* regby_code tag, empty content, role toggle and login polish ([54975dd](https://github.com/ZenTenApp/regby-web/commit/54975dd8c6c151ce3780510e661459f99a62c19a))

# [1.1.0](https://github.com/ZenTenApp/regby-web/compare/v1.0.0...v1.1.0) (2026-10-20)


### Features

* QR carries the shared text itself, scanned text shows directly ([1f6d613](https://github.com/ZenTenApp/regby-web/commit/1f6d613460cbb3e0418800f982cef13975f14407))

# 1.0.0 (2026-10-20)


### Bug Fixes

* load broker key from .env.production in tests ([1eadd80](https://github.com/ZenTenApp/regby-web/commit/1eadd809b0ddb1ddaf06a1ec6b1f229fbf01b423))


### Features

* ReGBY web client with release pipeline ([44c5a35](https://github.com/ZenTenApp/regby-web/commit/44c5a35e7366e0026a5fcefd0119797673582325))
* ReGBY wordmark on login, tap to switch variant ([731e0a0](https://github.com/ZenTenApp/regby-web/commit/731e0a00b7121bfdf5ad291e5d8c60ac0832a132))
