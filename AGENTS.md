# regby-web

Web client for ReGBY (see `../regby-middleware/docs/protocol.md`). A merchant
sends any text to the broker and shows the text itself as a QR plus the
returned 8-digit code as digits; a customer scans the QR and reads the text
directly, or types the code and gets the text back through the broker.

## Rules
- The protocol is `@regby/sdk` and `@regby/react` (`../regby-sdk`), installed
  from npm. `npm run vendor:sdk` installs a local SDK build for testing only,
  without saving it: never point `package.json` at `vendor/`, which is
  git-ignored. A protocol fix lands in the SDK, never as a local copy here. The
  app keeps its wording (`services/regby/errors.ts`), the envelope fallback
  (`services/regby/client.ts`), the relay list (`config/regby.ts`), and the
  key handling.
- The broker is untrusted. Never render broker-supplied text except the
  redeemed content, and render that as plain text only (no HTML, no links).
- The broker's key comes only from its sources, asked once per page load,
  and is used once 2 of them name it (looked up by `@regby/sdk/broker-key`).
  The sources are the SDK's reference lists in `@regby/sdk/relays`, taken
  whole by `config/regby.ts`, never from env: the production build asks
  `regby@regby.org`, `regby@nostr.box` and the `about` of the "regby
  Guardian" profile; every other mode (staging, development, lan, test) asks
  `regby-staging@regby.org`, `regby-staging@nostr.box` and "regby-staging
  Guardian". A source the other 2 outvote, or one that does not answer while
  2 agree, only warns. Sources that disagree with no quorum block the app with
  a warning; too few answers stop it. Never pin, cache or fall back to a key.
- The reply intent decides success or failure, never the content: a success
  may carry empty content.
- Empty content is never encrypted, in either direction.
- Every event about a code carries it as `["regby_code", <code>]`, matching
  the broker's replies (the merchant's first request has no code yet). The
  code travels only in that tag, never in content: the redeem request's
  content is `""`, and the minted code is read from the reply's tag.
- Every published event carries `["client", "regby-web"]` (DM relays reject
  writes without one) and a NIP-40 `expiration` within 72 h, or 10 days for a
  report to Guardian.
- Broker key problems, and a broker that did not answer in time (a request or
  redeem that timed out: the broker may be down), are reported to the broker's
  Guardian by `@regby/sdk/guardian` (`createReporter` in
  `services/regby/client.ts`), from a throwaway key of the reporter's own,
  never the user's: production's from the production build, staging's from
  every other mode. Reporting the other errors met inside a role is built and
  tested but switched off (`REPORT_ROLE_ERRORS` in `config/regby.ts`): keep
  that code, and turn it on only when asked. A report never holds the text,
  the code, a secret key, the user's npub or the other side's, and never
  delays or changes what the user sees. The login's broker banner and dialog
  say "Tech support notified."; keep that true.
- Login is automatic: a NIP-07 extension's key if installed and approved,
  else a demo key. Ask the extension once per page load; Back to the role
  choice keeps the identity. The user's envelope pick (NIP-17 default) only
  falls back when the signer lacks its cipher.
- The SSH login stays in code but is not offered on the login screen. It
  must use the same derivation as `chat` and `usdt-pay`
  (Ed25519 seed -> BIP39 entropy -> NIP-06 `m/44'/1237'/0'/0/0`, pinned by
  chat's vectors), always as the zero card: `0000` as both labels, never
  typed (the passphrase only decrypts the key). The wallet label first
  replaces the seed with meltify's `-s` derivation,
  `SHA256(SHA256(name) || seed)`, as chat's subaccount does, then the card
  label is the BIP39 passphrase over those words, as zentenpay's Cards. So
  chat and usdt-pay show the same npub for a key only with `0000` as both
  labels; their unlabelled default is a different npub.
- Secrets (PEM, passphrase, secret key) never enter React state.
