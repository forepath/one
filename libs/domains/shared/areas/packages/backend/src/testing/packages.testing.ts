import type { ContributorPackage } from '@forepath/shared/backend/util-contributor-packages';

/** An official package that runs. */
export const createTestPackage = (values: Partial<ContributorPackage> = {}): ContributorPackage => ({
  entry: '@decabill/acme',
  key: 'acme',
  name: '@decabill/acme',
  displayName: 'Acme',
  version: '1.0.0',
  publisher: 'Acme Ltd.',
  state: 'loaded',
  signature: 'signed',
  official: true,
  unconfirmed: false,
  checksum: 'a'.repeat(64),
  publicRoutes: [],
  ...values,
});
