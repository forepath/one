import { OUTPUT_SETTINGS } from './output.settings';

describe('OUTPUT_SETTINGS', () => {
  const read = (env: string, value?: string) => {
    if (value === undefined) delete process.env[env];
    else process.env[env] = value;

    return { ...OUTPUT_SETTINGS.values };
  };

  afterEach(() => OUTPUT_SETTINGS.variables.forEach(({ env }) => delete process.env[env]));

  it('has defaults', () => {
    expect(read('BILLING_POSTAL_COVER_PAGE')).toEqual({
      postalProvider: 'pingen',
      postalCoverPage: true,
      postalAddressPosition: 'left',
      retentionDays: 7,
      coordinatorInterval: '60000',
    });
  });

  it('leaves the cover page out only for `false`', () => {
    expect(read('BILLING_POSTAL_COVER_PAGE', ' False ').postalCoverPage).toBe(false);
    expect(read('BILLING_POSTAL_COVER_PAGE', 'no').postalCoverPage).toBe(true);
  });

  it('puts the address to the left unless it says right', () => {
    expect(read('BILLING_POSTAL_ADDRESS_POSITION', 'RIGHT').postalAddressPosition).toBe('right');
    expect(read('BILLING_POSTAL_ADDRESS_POSITION', 'centre').postalAddressPosition).toBe('left');
  });

  it('keeps jobs for 1 to 365 days, and for the usual time with other values', () => {
    expect(read('BILLING_SPOOLER_RETENTION_DAYS', '365').retentionDays).toBe(365);
    expect(read('BILLING_SPOOLER_RETENTION_DAYS', '366').retentionDays).toBe(7);
    expect(read('BILLING_SPOOLER_RETENTION_DAYS', '0').retentionDays).toBe(7);
  });
});
