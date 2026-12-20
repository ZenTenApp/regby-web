import { BadgeCheck, CircleAlert, TriangleAlert } from 'lucide-react';

import { REGBY_BROKER_LABEL } from '@/config/regby';
import { npub } from '@/lib/npub';
import type { BrokerKey } from '@regby/sdk/broker-key';

import { ICON_SIZE } from './icon';
import { Spinner } from './Spinner';

/** The broker this page talks to, by the name its key is looked up under.
 *  A source the others outvoted shows as a warning; a mismatch or a failed
 *  lookup is the end of the page: the roles stay locked and this says why. */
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
      const outvoted = broker.against.length > 0;
      const Icon = outvoted ? TriangleAlert : BadgeCheck;
      return (
        <p
          className="broker-id"
          data-status={outvoted ? 'outvoted' : 'resolved'}
          title={`${npub(broker.pubkey)}\nConfirmed by ${broker.by.join(', ')}`}
        >
          <Icon size={ICON_SIZE} aria-hidden />
          <span>
            Broker: {REGBY_BROKER_LABEL}
            {outvoted && ` (${broker.against.join(', ')} names another key)`}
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
