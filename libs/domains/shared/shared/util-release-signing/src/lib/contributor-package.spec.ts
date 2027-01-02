import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { CONTRIBUTOR_MANIFEST_FILE, CONTRIBUTOR_SIGNATURE_FILE } from './constants/contributor-package.constants';
import {
  checkContributorPackage,
  contributorManifestBytes,
  createContributorManifest,
  signContributorManifest,
} from './contributor-package';
import { generateReleaseKeyPair } from './signature';

const KEY = generateReleaseKeyPair();
const DESCRIPTION = {
  key: 'acme-backup',
  displayName: 'Acme Backup',
  hostApi: { decabill: 1 },
  publicRoutes: ['GET contributor/addon/acme-backup/status'],
};

describe('contributor packages', () => {
  let root: string;
  const write = (path: string, content: string): void => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  const describePackage = async (sign: boolean): Promise<void> => {
    const manifest = await createContributorManifest(root, DESCRIPTION);

    write(CONTRIBUTOR_MANIFEST_FILE, contributorManifestBytes(manifest).toString());

    if (sign) write(CONTRIBUTOR_SIGNATURE_FILE, JSON.stringify(signContributorManifest(manifest, KEY.privateKeyPem)));
  };
  const check = (keys = [KEY.publicKeyPem]) => checkContributorPackage(root, keys);

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'contributor-package-'));
    write('package.json', JSON.stringify({ name: '@acme/backup', version: '1.2.0' }));
    write('src/index.js', 'module.exports = {};');
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('accepts a package as it was signed', async () => {
    await describePackage(true);

    expect(await check()).toMatchObject({
      status: 'signed',
      keyId: KEY.keyId,
      manifest: { key: 'acme-backup', package: '@acme/backup', version: '1.2.0' },
    });
  });

  it('does not know the key of somebody else', async () => {
    await describePackage(true);

    expect(await check([generateReleaseKeyPair().publicKeyPem])).toMatchObject({ status: 'unknown' });
    expect(await check([])).toMatchObject({ status: 'unknown' });
  });

  it.each([
    ['changed', 'src/index.js', 'the file "src/index.js" was changed'],
    ['added', 'src/more.js', 'the file "src/more.js" was added'],
  ])('notices a file that was %s', async (_, path, reason) => {
    await describePackage(true);
    write(path, 'module.exports = { evil: true };');

    expect(await check()).toMatchObject({ status: 'changed', reason });
  });

  it('notices a file that is missing', async () => {
    await describePackage(true);
    rmSync(join(root, 'src/index.js'));

    expect(await check()).toMatchObject({ status: 'changed', reason: 'the file "src/index.js" is missing' });
  });

  it('notices a changed list', async () => {
    await describePackage(true);

    const manifest = await createContributorManifest(root, { ...DESCRIPTION, publicRoutes: [] });

    write(CONTRIBUTOR_MANIFEST_FILE, contributorManifestBytes(manifest).toString());

    expect((await check()).status).toBe('unknown');
  });

  it('names the public addresses of a package without a signature', async () => {
    await describePackage(false);

    const result = await check();

    expect(result).toMatchObject({ status: 'unsigned', reason: 'the package has no signature' });
    expect(result.manifest?.publicRoutes).toEqual(DESCRIPTION.publicRoutes);
  });

  it('gives other files another checksum', async () => {
    const before = (await check()).checksum;

    expect((await check()).checksum).toBe(before);
    write('src/index.js', 'module.exports = { more: true };');
    expect((await check()).checksum).not.toBe(before);
    expect(await check()).toMatchObject({ status: 'unsigned', manifest: null });
  });

  it('only signs packages that contain their dependencies', async () => {
    write('package.json', JSON.stringify({ name: '@acme/backup', version: '1.2.0', dependencies: { left: '1.0.0' } }));
    await expect(describePackage(true)).rejects.toThrow('has to contain its dependency "left"');

    write('node_modules/left/package.json', '{}');
    await describePackage(true);
    expect((await check()).status).toBe('signed');
  });

  it('refuses links', async () => {
    symlinkSync('/etc/hostname', join(root, 'src/link.js'));

    await expect(check()).rejects.toThrow('"src/link.js", which is not a normal file');
  });
});
