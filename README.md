# regby-web

Mobile-friendly web client for [ReGBY](../regby-middleware/docs/protocol.md).

- **Merchant**: enter any text (empty allowed: shows an empty-QR placeholder), get it back as a QR plus a one-minute 8-digit
  code shown as four coloured pairs. The screen flips to "Redeemed by npub…"
  when a customer redeems the code. If anyone else typed it too, the code is
  void and the merchant starts over with a new one.
- **Customer**: read the QR with the phone's own camera (the text itself, no
  broker involved) or type the code (redeemed through the broker); the
  merchant's text is shown exactly as written, with a Copy button.

Login has no form. With a NIP-07 signer extension installed, the page asks
it for the key on load; declined, skipped ("Use a demo key instead") or with
no extension, the page uses a throwaway demo key for this tab. The user then
picks NIP-17 (default) or NIP-04 and a role. The key lasts as long as the
page: Back to the role choice does not ask the extension again.

When the broker's key cannot be verified, or one of its sources is wrong or
silent, the page tells the broker's operator, even before anyone signs in: a
NIP-17 message to the "regby Guardian" profile, or "regby-staging Guardian"
from any build but production's, that opens with "ReGBY is 2of3" or "ReGBY
is out of order" and lists each source with the key it named as npub and
hex. It comes from a throwaway key the page makes for its
reports, so the user signs nothing and is never named, and the login's broker
banner and dialog tell the user tech support was notified. Relays keep the
message for 10 days.
Inside a role, only a broker that did not answer in time is reported, so the
operator hears when the broker may be down. Other errors met there (relays, a
busy broker, signer, a conflict, a text mismatch) are not reported for now;
`REPORT_ROLE_ERRORS` in `src/config/regby.ts` turns that on. No report ever
holds the text, the code, the user's npub or anyone else's.

The login with a passphrase-protected Ed25519 OpenSSH key (`SshKeyScreen`)
stays in the code but is not offered on the login screen. The SSH key uses
the same derivation as `chat` and `usdt-pay`; its passphrase is the only
string asked for and only decrypts the key. The npub it logs in as is always
the zero card: Card `0000` (as in zentenpay) of wallet `0000`
(`meltify -s 0000`), with no way to type other labels. chat and usdt-pay
show that npub for the key only with `0000` as both labels; without labels
they show the key's own npub, a different one.

## Run

```bash
npm install              # also enables the gitleaks pre-commit scan (`prepare`)
npm run dev              # http://localhost:5173, against the staging broker
npm run dev:lan          # https on the LAN, so Paste works on a phone
```

| script | does |
| --- | --- |
| `npm run build` | typecheck and build to `dist/` (static, host anywhere over https) |
| `npm run build:staging` | the same against the staging broker, served from `/regby-staging/` |
| `npm run typecheck` | `tsc -b` |
| `npm test` | envelope fallback, relay choice and SSH-to-npub parity vectors |
| `npm run test:coverage` | the same, with coverage to `coverage/` (pull requests show it as a comment) |
| `npm run hooks:install` | install the pinned gitleaks and enable `.githooks/pre-commit`; `npm install` runs it, outside CI |
| `npm run vendor:sdk` | local testing: build `../regby-sdk` and install it over the npm release (see below) |

## ReGBY SDK

The protocol, the relay round trip and the React hooks come from
[`@regby/sdk` and `@regby/react`](../regby-sdk), installed from npm. To try
an SDK change before it is released, `npm run vendor:sdk` builds
`../regby-sdk` (or another checkout, `REGBY_SDK_DIR=...`), packs both into
`vendor/` (git-ignored) and installs those tarballs without saving them:
`package.json` and `package-lock.json` stay on the npm versions, so CI and
the deploys run the release. `npm ci` puts the npm release back. Once the SDK
change is published, raise the versions in `package.json` to it.

## Deploy

Push to `main` runs [.github/workflows/deploy.yml](.github/workflows/deploy.yml):
a `feat`/`fix` commit releases (semantic-release tags `vX.Y.Z`, writes
`CHANGELOG.md`) and publishes `dist/` to GitHub Pages at
https://demo.regby.org/; other commit types do nothing. The production build
asks the production broker's sources (`regby@regby.org`, `regby@nostr.box` and
the "regby Guardian" profile, from `@regby/sdk/relays`); its key is looked up
at page load and used once 2 of them agree.

Push to `staging` runs
[.github/workflows/deploy-staging.yml](.github/workflows/deploy-staging.yml):
every push builds with `npm run build:staging` (the staging broker's sources,
`regby-staging@regby.org`, `regby-staging@nostr.box` and the "regby-staging
Guardian" profile, 2 of which must agree, base path `/regby-staging/`) and uploads to
https://nostr.box/regby-staging/ through [scripts/deploy-sftp.sh](scripts/deploy-sftp.sh).
No release or tag.

Every pull request into `main` or `staging` runs
[.github/workflows/checks.yml](.github/workflows/checks.yml): typecheck,
tests and a build against the target branch's broker names, so a broken build
shows on the pull request before the merge deploys it. It also scans every
commit a pull request or a push to those branches adds for secrets (gitleaks).

Repo secrets: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH_STAGING` (the
`regby-staging` folder in nostr.box's docroot, emptied of anything the build
lacks on every deploy), `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`
(`ssh-keyscan <DEPLOY_HOST>`, unhashed), `MATRIX_ACCESS_TOKEN`.

## Layout

| path | role |
| --- | --- |
| `src/config/regby.ts` | Broker's key sources by Vite mode (the SDK's reference lists, looked up by `@regby/sdk/broker-key`) and their quorum, its Guardian, its clock skew, DM relays |
| `src/services/regby/` | The SDK client and Guardian reporter wired to that config, the envelope fallback, failure texts |
| `src/services/keys/` | NIP-07 extension, SSH login, NIP-06 derivation |
| `src/services/ssh/`, `src/services/worker/` | OpenSSH parsing and the bcrypt key worker, ported from `chat` |
| `src/screens/` | One file per screen; `src/App.tsx` holds the flow |

## License

The code is released under the [MIT License](LICENSE).
The ReGBY™ name and logo are trademarks of ZenTen and are not covered by the MIT License.
See [TRADEMARKS.md](TRADEMARKS.md).
