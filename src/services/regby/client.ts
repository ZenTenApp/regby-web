/**
 * The app's ReGBY client: `@regby/sdk` wired to this deployment's broker and
 * relays. One client per visit to a role; it owns the relay sockets and
 * closes them when the user leaves the role.
 *
 * The SDK never switches envelope on its own, so the fallback the login
 * screen promises (the user's pick, unless the signer lacks its cipher) is
 * decided here, before a client exists.
 */
import { createRegbyClient, type Cipher, type Envelope, type RegbyClient, type RegbySigner } from '@regby/sdk/client';
import { createGuardianReporter, type GuardianReporter, type IncidentReporter } from '@regby/sdk/guardian';

import { CLIENT_NAME, REGBY_CLOCK_SKEW_SECONDS, REGBY_GUARDIAN, REGBY_RELAYS, REPORT_ROLE_ERRORS } from '@/config/regby';

/** The signer's cipher for `envelope`, or null when it lacks it: NIP-17 seals with NIP-44. */
export function envelopeCipher(signer: RegbySigner, envelope: Envelope): Cipher | null {
  return envelope === 'nip17' ? signer.nip44 : signer.nip04;
}

const OTHER_ENVELOPE: Record<Envelope, Envelope> = { nip04: 'nip17', nip17: 'nip04' };

/** `preferred` when the signer can speak it, else the other one. A signer
 *  always has one of the two (`nip07Signer` refuses one with neither). */
export function usableEnvelope(signer: RegbySigner, preferred: Envelope): Envelope {
  return envelopeCipher(signer, preferred) === null ? OTHER_ENVELOPE[preferred] : preferred;
}

/** The relays meant to take `envelope`: a relay that refuses gift wraps
 *  still costs an AUTH, an extension prompt with NIP-07, as dm1 does until
 *  its config is fixed. */
export function relaysFor(envelope: Envelope): string[] {
  return REGBY_RELAYS.filter((relay) => envelope === 'nip04' || relay.nip17).map((relay) => relay.url);
}

/** Tells Guardian what goes wrong in front of the user, from a throwaway key
 *  of the reporter's own: the user signs nothing and no report names them.
 *  One per page rather than per client: a broker key warning comes before
 *  anyone signs in, and leaving a role closes the client with a report maybe
 *  still on its way. Reports are gift wraps whatever envelope the user picked. */
export function createReporter(): GuardianReporter {
  return createGuardianReporter({
    guardian: REGBY_GUARDIAN,
    relays: relaysFor('nip17'),
    clientName: CLIENT_NAME,
    appVersion: __APP_VERSION__,
  });
}

/** `reporter` passing on only a broker that did not answer in time: the one
 *  error in a role that says the broker may be down, so Guardian hears of it
 *  while the rest stays off. */
function timeoutsOnly(reporter: IncidentReporter): IncidentReporter {
  return {
    report: (incident) => {
      if (incident.kind === 'error' && incident.error.reason === 'timeout') reporter.report(incident);
    },
  };
}

/** A client for `signer` speaking `envelope`, which must be one it can (see
 *  `usableEnvelope`), to the broker at `brokerPubkey`, as its sources agreed.
 *  It tells `reporter` all it runs into while `REPORT_ROLE_ERRORS` is on, and
 *  only a broker that did not answer in time while it is off. */
export function createClient(
  signer: RegbySigner,
  envelope: Envelope,
  brokerPubkey: string,
  reporter: IncidentReporter,
): RegbyClient {
  return createRegbyClient({
    signer,
    reporter: REPORT_ROLE_ERRORS ? reporter : timeoutsOnly(reporter),
    envelope,
    broker: { pubkey: brokerPubkey, clockSkewSeconds: REGBY_CLOCK_SKEW_SECONDS },
    relays: relaysFor(envelope),
    clientName: CLIENT_NAME,
  });
}
