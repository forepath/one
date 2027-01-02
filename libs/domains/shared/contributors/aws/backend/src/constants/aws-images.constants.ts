const CANONICAL_OWNER = '099720109477';
const DEBIAN_OWNER = '136693071363';
const ubuntu = (version: string): { owner: string; name: string } => ({
  owner: CANONICAL_OWNER,
  name: `ubuntu/images/hvm-ssd*/ubuntu-*-${version}-{arch}-server-*`,
});

/** Images that customers can choose. `{arch}` is the processor architecture. */
export const IMAGES: ReadonlyArray<{
  distribution: string;
  version: string;
  label: string;
  owner: string;
  name: string;
}> = [
  { distribution: 'ubuntu', version: '26.04', label: 'Ubuntu 26.04 LTS', ...ubuntu('26.04') },
  { distribution: 'ubuntu', version: '24.04', label: 'Ubuntu 24.04 LTS', ...ubuntu('24.04') },
  { distribution: 'ubuntu', version: '22.04', label: 'Ubuntu 22.04 LTS', ...ubuntu('22.04') },
  { distribution: 'debian', version: '13', label: 'Debian 13', owner: DEBIAN_OWNER, name: 'debian-13-{arch}-*' },
  { distribution: 'debian', version: '12', label: 'Debian 12', owner: DEBIAN_OWNER, name: 'debian-12-{arch}-*' },
];
