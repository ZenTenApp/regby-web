# regby-web: how it was built

Summary of the session that created this project (2026-10-19).

## The request

A new web app in `nostrdev/regby-web`, built from the design PNGs in the
project root and this spec:

- **Merchant**: pick role, log in (extension, or SSH key pasted or from file),
  enter multi-line content, generate a code, see a QR and the ReGBY code.
- **Customer**: code inputs under an empty text box, the keyboard hidden until
  an input is tapped; then the redeemed content shown in that box as plain
  text (newlines kept, like a chat app) with a Copy button. The merchant's QR
  is read by the phone's own camera; the app has no scanner.
- Every screen has a Back button.

## Sources read before writing code

- `regby-middleware/docs/protocol.md`, `flow-examples.md`,
  `recipient-checks.md`, and `src/protocol.ts` (binary-content regex, code
  shape). These define the wire format the app speaks.
- `usdt-pay/utils/regby.ts`, `config/nostr.ts`: the existing app-side client
  (relays, failure intents, `client` tag, expiry, size caps).
- `chat/src/services/ssh/*`, `services/worker/*`, `services/crypto/nip06.ts`,
  `services/nostr/authed-pool.ts`, `pages/LoginPage.tsx`: the SSH-key login
  and the NIP-42 pre-auth that this app ports.

## Decisions

| topic | decision | why |
| --- | --- | --- |
| Stack | Vite, React 19, strict TS, `nostr-tools`, `qrcode`, `lucide-react`, `@fontsource/inter` | Matches `chat`; strict CSP means no CDN fonts |
| Login options | Automatic since 2026-12: a NIP-07 extension's key when one is installed and its prompt (opened on page load) is approved, a demo key otherwise (declined, skipped with "Use a demo key instead", or no extension found within 300 ms of page load, load itself waited for at most 2 s). Then NIP-17 or NIP-04 and a role button. SSH login kept in code, not offered | Figma `figma/Login (Light Mode).svg` and its two dev notes. Originally Generate KeyPair, Login with Signer, Login with SSH Key, as the first Login PNG showed |
| SSH derivation | Ed25519 seed, BIP39 entropy, NIP-06 `m/44'/1237'/0'/0/0` | Same derivation as chat and usdt-pay; pinned by a test using chat's vectors |
| SSH labels | Fixed to the zero card: Wallet Label (`meltify -s`) and Card Label (BIP39 passphrase) both `0000`, not typed; the passphrase only decrypts the key | One string to enter; each key always lands on its own zero card. Cards as in zentenpay, pinned by the official BIP39 vector |
| Unencrypted SSH keys | Refused | Same rule as chat |
| bcrypt | In a module Web Worker, terminated after login | Seconds-long synchronous call; terminating drops cloned secrets |
| Secrets | PEM and passphrase live in DOM refs, never React state | Ported discipline from chat |
| Session | In memory only; the identity lasts the page and Back to the role choice keeps it; reload starts over | Simplest and safest; the extension is asked once per page load |
| Relays | `dm1.zentext.me`, `dm2.nostr.box`, `dm3.npub.cx`, AUTH before every request | These relays return an empty EOSE to an unauthenticated REQ |
| Requests | NIP-17 by default: a kind 14 message (`p`, `i`, on the redeem the `regby_code` tag, and the wrap's `expiration` repeated, content `""`), sealed by the signer and gift wrapped (kind 1059, one-time key) with `p`, `expiration` (72 h less 60 s) and `client=regby-web` on the wrap, at the real time, never backdated. The same message is also sealed and wrapped for the signer's own key (NIP-17's sender copy) once the request is out and its reply has settled (answered, refused or timed out), so an extension's prompts for it hold back neither; published best effort and never opened here. NIP-04 kind 4 with the same tags when NIP-04 is picked at login, or the extension lacks NIP-44 | The spec recommends NIP-17; the broker answers each request in its own spec and reads only recent wraps; the copy lets the user's other NIP-17 clients show the request |
| Replies | Subscribed before publishing. NIP-04: on `#e`, author pinned to the broker. NIP-17: wraps to this key from 2 minutes before the request, opened and kept only if sealed by the broker, written by it, addressed to this key alone, and naming the request in `e`. Intent decides, never content; a NIP-04 `""` is never decrypted; the minted code is read from the `regby_code` tag (the reply's content is the merchant's own text echoed); on other replies the tag must match the code when present | Protocol rules |
| Failure text | App's own text per failure intent | Broker sends no text by design |
| Mint pre-checks | Broker's binary class, and the broker's text limit: the largest reply (`regby_content_delivered` as a NIP-17 wrap) must fit the relays' 4096-byte event cap, 1025 ASCII characters, fewer with line breaks, quotes or non-ASCII text. The compose box caps at 1000 characters and checks the real fit as the merchant types, so such a text is refused before Generate. Empty is valid | Broker or relay would silently drop these |
| QR payload | The content itself; the code is typed only | Changed after v1.0.0 at the user's request. Text over QR capacity (~2.9 KB) shows a fallback pointing to the code |
| Display of redeemed text | Plain text, `white-space: pre-wrap`, hidden and bidi characters stripped for display only; Copy keeps the original | Broker is untrusted |
| Merchant code screen | Countdown from the request `created_at`. `regby_content_delivered` shows as "Redeemed by npub…". Expiry and a `regby_conflict` (a customer refused after the winner) both void the code: the boxes empty, and Generate (a new code for the same text) sits under them, in the same 247x49 slot as Paste and Clear. The status line reads "Code expired. Generate a new code." or, on a conflict, "Warning: Please confirm with customer." in the warning colour (Figma `figma/Merchant conflict and redesign.svg`). A delivered notice whose text differs from what was shared shows a boxed "Text mismatch" alert | Broker anchors expiry to `created_at`; whoever typed the code first may be an onlooker, and nothing on screen can tell which pubkey is the customer at the counter |
| Customer redeem screen | A failed redeem fills the empty text frame with its reason, grey not red: icon and title in the sender strip ("Code expired", "Code locked", "Code not found", else "Error encountered", which covers `regby_code_already_redeemed`), the icon large in the frame, "Request and enter new code." in the copy strip (a relay failure keeps its own text), boxes cleared for the next code (Figma `figma/redeem-scenarios.svg`). Back clears the failure first; only Back from the empty frame returns to the role choice | A refused customer retries with a new code; a stray Back should not throw them out of the role |
| Customer content screen | Clear under the code, in Paste's slot, returns to the empty redeem screen, as Back does | Figma `figma/conflict.svg` |
| Broker key | Only from its sources, asked in parallel once per page load and held in memory only; nothing pins or caches a key, and each nostr.json is fetched past the HTTP cache (`cache: 'no-store'`), so a changed key counts on the next reload. The production build asks three: `regby@regby.org` and `regby@nostr.box` (redirects refused) and the newest signed kind 0 of "regby Guardian" (`npub1jttz…pvu3x`, hardcoded, read from purplepag.es, relay.primal.net and relay.snort.social), whose `about` must hold exactly one key, as an npub or 64 lowercase hex. Every other mode (staging, development, lan, test) asks `regby-staging@regby.org`, `regby-staging@nostr.box` and "regby-staging Guardian" (`npub12qu4…43tu`, same relays), so a local run never talks to the production broker; tests make every relay unreachable, so there the two names decide. A key is used once 2 sources name it and no other key can still reach 2; each source has 8 s. The login card's foot reads "Broker: regby@regby.org" with a spinner while resolving, a check once resolved (npub and confirming sources as tooltip). A source the other two outvoted, or one that did not answer while the other two agree, turns that line into a yellow banner, "2 of 3 Services still working. Tech support notified." (which source and why as tooltip; the app carries on). Sources that disagree with no quorum, or too few answers, lock the roles and lay a "Service is out of order" dialog over the card, with no way to close it, that reloads the page after 60 s so the sources are asked again; the foot then shows no broker line. The CSP's `connect-src` takes `https://regby.org` and `https://nostr.box`; the profile relays come in under `wss:` | No single web server or relay chooses the broker: taking over one source can at most raise a warning (production) or block the app, never redirect it. A key rotation needs no rebuild. Both source lists are the SDK's reference sources in `@regby/sdk/relays`, taken whole by `config/regby.ts` with no env to swap one in; a test checks every name's domain is in the CSP. The lookup and tally are `@regby/sdk/broker-key` (`useBrokerKey` from `@regby/react`) |
| Reports | Broker key problems go to the broker's Guardian profile (regby Guardian from the production build, regby-staging Guardian from every other mode) as NIP-17 messages from a throwaway key of the reporter's own, over dm1, dm2 and dm3 (dm1 refuses gift wraps until its config is fixed), `expiration` 10 days. Each opens with one line, "ReGBY is 2of3" (how many sources named the key, of all asked) or "ReGBY is out of order", then every source in order with the key it named as npub and hex, then `App`, `SDK Version` and `Time`. One reporter per page, apart from the role's client, so a broker key warning goes out before anyone signs in. Sent: a wrong or silent broker source, sources that disagree, too few answers. Errors met inside a role (relay, broker and signer failures, a conflict, a text mismatch) are built but off: `REPORT_ROLE_ERRORS` in `config/regby.ts`. The login's broker banner and dialog say "Tech support notified." | The operator otherwise hears of none of these: a page that cannot verify the broker never talks to it. The user is never asked to sign a report, and none names them. |

## Verification

- `tsc -b` clean, `vite build` clean, `vitest` passes (code
  normalisation, mint pre-checks, display sanitising, SSH-to-npub parity).
- Screenshots at desktop and 390 px compared with the PNGs. Fixed during
  review: textarea text running under the Paste/Clear buttons, title size on
  mobile, an ignored `frame-ancestors` CSP directive.
- End-to-end against a real broker on the real DM relays: code minted, wrong
  code showed "Invalid ReGBY Code. Please input the correct code.", content
  arrived byte for byte (newlines, spaces, unicode), merchant saw "Redeemed
  by", reuse refused.
- Bug found and fixed: a broker refusal arriving before the publish settled
  was an unhandled rejection; the reply promise is now observed before
  publishing.

## Open points

- The key in `regby-middleware/.env` (`abd143…`, called local) is also used
  by another running broker, likely staging. During the test both answered
  and the app took the other one's code. The local broker was stopped and
  its day file deleted. Give local runs their own key.
- No testing against the production broker was done.
- The design PNGs still sit in the project root.
- Nothing is committed; the repo was only `git init`ed.
