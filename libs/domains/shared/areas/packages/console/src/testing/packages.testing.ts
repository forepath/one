import type { InstalledPackage } from '@forepath/packages-api';

/** An official package that runs. */
export const createTestPackage = (change: Partial<InstalledPackage> = {}): InstalledPackage => ({
  key: 'acme',
  name: '@decabill/acme',
  displayName: 'Acme',
  version: '1.0.0',
  publisher: 'Acme Ltd.',
  state: 'loaded',
  signature: 'signed',
  isOfficial: true,
  needsConfirmation: false,
  isRestartNeeded: false,
  checksum: 'abc',
  publicRoutes: [],
  problem: null,
  ...change,
});

/** jsdom has no `matchMedia`, which the tables and modals ask. */
export function provideMatchMedia(): void {
  window.matchMedia ??= (media) =>
    ({
      matches: false,
      media,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as MediaQueryList;
}
