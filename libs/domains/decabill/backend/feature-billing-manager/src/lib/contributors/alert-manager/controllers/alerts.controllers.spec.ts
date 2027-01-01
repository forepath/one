import { ALERT_SEND_THROTTLE } from '../constants/alert-manager.constants';

import { AdminAlertsController } from './admin-alerts.controller';
import { AlertsController } from './alerts.controller';

describe('limits of the channel routes', () => {
  // Creating and changing a channel looks up a name the customer entered and can send a code.
  it.each([
    ['customers', AlertsController.prototype],
    ['administrators', AdminAlertsController.prototype],
  ])('lets %s create and change only a few channels a minute', (_name, controller) => {
    for (const route of [controller.createChannel, controller.updateChannel]) {
      expect(Reflect.getMetadata('THROTTLER:LIMITdefault', route)).toBe(ALERT_SEND_THROTTLE.default.limit);
      expect(Reflect.getMetadata('THROTTLER:TTLdefault', route)).toBe(ALERT_SEND_THROTTLE.default.ttl);
    }
  });
});
