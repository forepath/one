import { Inject, Injectable } from '@nestjs/common';

import { LIVE_MODULE_OPTIONS } from './live.constants';
import type { LiveBusMessage, LiveModuleOptions } from './live.types';
import { PubSubBus } from './pub-sub-bus';

@Injectable()
export class LiveBusService extends PubSubBus<LiveBusMessage> {
  constructor(@Inject(LIVE_MODULE_OPTIONS) { applicationId }: LiveModuleOptions) {
    super(applicationId, 'live');
  }
}
