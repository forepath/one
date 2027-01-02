import { DECABILL_BILLING_STACK_DIR } from '../constants/decabill-billing.constants';

import { buildDecabillBillingUpdateCommand } from './decabill-billing-update.utils';

describe('decabill-billing-update.utils', () => {
  describe('buildDecabillBillingUpdateCommand', () => {
    it('targets the Decabill billing stack directory', () => {
      const command = buildDecabillBillingUpdateCommand();

      expect(command).toContain(`cd ${DECABILL_BILLING_STACK_DIR}`);
      expect(command).toContain('docker compose up -d --pull=always');
      expect(command).toContain('/var/log/decabill-billing-update.log');
    });
  });
});
