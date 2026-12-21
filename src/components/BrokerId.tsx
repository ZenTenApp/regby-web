import { BadgeCheck, CircleAlert, TriangleAlert } from 'lucide-react';

import { REGBY_BROKER_LABEL } from '@/config/regby';
import { npub } from '@/lib/npub';
import type { BrokerKey } from '@regby/sdk/broker-key';

import { ICON_SIZE } from './icon';
import { Spinner } from './Spinner';

/** Why a resolved key still warns: each list of sources, and what it says of
 *  them. Either way the key stands, but a source is wrong or gone, and one
 *  more could stop the page. */
const SOURCE_WARNINGS: readonly (readonly ['against' | 'unanswered', string])[] = [
  ['against', 'names another key'],
  ['unanswered', 'did not answer'],
];

/** The broker this page talks to, by the name its key is looked up under.
 *  A source the others outvoted, or one that failed, shows as a warning; a
 *  mismatch or a failed lookup is the end of the page: the roles stay locked
 *  and this says why. */
export function BrokerId({ broker }: { broker: BrokerKey }) {
  switch (broker.status) {
    case 'resolving':
      return (
        <p className="broker-id" data-status="resolving">
          <Spinner />
          Broker: {REGBY_BROKER_LABEL}
        </p>
      );
    case 'resolved': {
      const warnings = SOURCE_WARNINGS.filter(([list]) => broker[list].length > 0).map(
        ([list, says]) => `${broker[list].join(', ')} ${says}`,
      );
      const warned = warnings.length > 0;
      const Icon = warned ? TriangleAlert : BadgeCheck;
      return (
        <p
          className="broker-id"
          data-status={warned ? 'warned' : 'resolved'}
          title={`${npub(broker.pubkey)}\nConfirmed by ${broker.by.join(', ')}`}
        >
          <Icon size={ICON_SIZE} aria-hidden />
          <span>
            Broker: {REGBY_BROKER_LABEL}
            {warned && ` (${warnings.join('; ')})`}
          </span>
        </p>
      );
    }
    case 'mismatch':
      return (
        <p className="broker-id" data-status="mismatch" role="alert">
          <TriangleAlert size={ICON_SIZE} aria-hidden />
          <span>Broker keys do not match ({broker.sources.join(', ')}). ReGBY is blocked.</span>
        </p>
      );
    case 'failed':
      return (
        <p className="broker-id" data-status="failed" role="alert">
          <CircleAlert size={ICON_SIZE} aria-hidden />
          <span>Could not verify broker {REGBY_BROKER_LABEL}. Reload to try again.</span>
        </p>
      );
  }
}
