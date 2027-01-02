import {
  type BillingNotificationSink,
  NOTICES,
  type NoticesApi,
  type ServiceRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { NETWORK_NOTICE_IPS_INACTIVE } from '../../constants/network-ips.constants';
import { NETWORK_MANAGER_MODULE_KEY } from '../../constants/network-manager.constants';

/** Notices about IDS / IPS for the customer. */
@Injectable()
export class NetworkManagerIpsNoticesService {
  constructor(@Inject(NOTICES) private readonly notices: NoticesApi) {}

  notifierFor(item: ServiceRecord): BillingNotificationSink {
    return this.notices.forModule(NETWORK_MANAGER_MODULE_KEY, {
      subscriptionId: item.subscriptionId,
      itemId: item.id,
    });
  }

  reportRunning(item: ServiceRecord, running: boolean): void {
    const notify = this.notifierFor(item);

    if (running) {
      notify.resolve?.({
        code: NETWORK_NOTICE_IPS_INACTIVE,
        recovery: {
          defaultMessage: { en: 'IDS / IPS is running again.', de: 'IDS / IPS läuft wieder.' },
        },
      });

      return;
    }

    notify({
      code: NETWORK_NOTICE_IPS_INACTIVE,
      severity: 'danger',
      defaultMessage: {
        en: 'IDS / IPS is not running on the server.',
        de: 'IDS / IPS läuft auf dem Server nicht.',
      },
    });
  }
}
