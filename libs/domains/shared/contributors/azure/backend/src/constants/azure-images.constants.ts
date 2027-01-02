const ubuntu = (
  release: string,
): { publisher: string; offer: string; skus: { gen2: string; gen1: string; arm: string } } => ({
  publisher: 'Canonical',
  offer: `ubuntu-${release}-lts`,
  skus: { gen2: 'server', gen1: 'server-gen1', arm: 'server-arm64' },
});

/** Images that customers can choose, with their variants per processor and generation. */
export const IMAGES = [
  { distribution: 'ubuntu', version: '26.04', label: 'Ubuntu 26.04 LTS', ...ubuntu('26_04') },
  { distribution: 'ubuntu', version: '24.04', label: 'Ubuntu 24.04 LTS', ...ubuntu('24_04') },
  { distribution: 'ubuntu', version: '22.04', label: 'Ubuntu 22.04 LTS', ...ubuntu('22_04') },
  {
    distribution: 'debian',
    version: '13',
    label: 'Debian 13',
    publisher: 'Debian',
    offer: 'debian-13',
    skus: { gen2: '13-gen2', gen1: '13', arm: '13-arm64' },
  },
] as const;
