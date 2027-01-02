import { recoveryKitText } from './backup-recovery-kit.utils';

describe('recoveryKitText', () => {
  it('writes folder, address and password of every backup set', () => {
    const text = recoveryKitText({
      serviceName: 'web-1',
      subscriptionItemId: 'item-1',
      createdAt: '2026-12-28T00:00:00.000Z',
      resticVersion: '0.20.0',
      sets: [
        {
          targetName: 'Storage',
          targetType: 's3',
          config: { endpoint: 'https://s3.example.com', bucket: 'b', path: 'x/' },
          folder: 'decabill-backups/item-1/set-1',
          password: 'secret-1',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
    });

    expect(text).toContain('Folder: b/x/decabill-backups/item-1/set-1');
    expect(text).toContain('Address: https://s3.example.com\n');
    expect(text).toContain('Encryption password: secret-1');
    expect(text).toContain('restic 0.20.0');
  });
});
