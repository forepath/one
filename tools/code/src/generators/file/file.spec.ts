import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { logger, type Tree } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';

import { areaGenerator } from '../area/area';
import { contributorGenerator } from '../contributor/contributor';
import { readLayout } from '../utils/structure-layout';
import { fileGenerator } from './file';
import { FILE_KINDS } from './kinds';

const WORKSPACE = join(__dirname, '../../../../..');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { checkPlace, needsTest } = require(join(WORKSPACE, 'tools/structure/lib/layout.cjs')) as {
  checkPlace(file: string): string | undefined;
  needsTest(file: string): boolean;
};
const BACKEND = 'libs/domains/decabill/areas/offers/backend';
const CONSOLE = 'libs/domains/decabill/areas/offers/console';

function createTree(): Tree {
  const tree = createTreeWithEmptyWorkspace();

  for (const file of [
    'tools/structure/layout.json',
    'tools/structure/licenses/AGPL-3.0.txt',
    'tools/structure/licenses/BUSL-1.1-Decabill.txt',
  ]) {
    tree.write(file, readFileSync(join(WORKSPACE, file)));
  }

  tree.write('tsconfig.base.json', '{"compilerOptions":{"paths":{}}}');

  for (const domain of ['decabill', 'agenstra', 'shared']) tree.write(`libs/domains/${domain}/.gitkeep`, '');

  return tree;
}

const created = (tree: Tree, root: string): string[] =>
  tree
    .listChanges()
    .map(({ path }) => path)
    .filter((path) => path.startsWith(root));
const read = (tree: Tree, file: string): string => tree.read(file, 'utf-8') ?? '';

// Jest cannot load Prettier, which Nx imports while running.
process.env.NX_SKIP_FORMAT = 'true';

describe('area and contributor generator', () => {
  let tree: Tree;

  beforeEach(() => {
    tree = createTree();
  });

  it('creates the parts with all required files', async () => {
    await areaGenerator(tree, { key: 'offers', domain: 'decabill', parts: 'backend, console,api' });

    for (const part of ['backend', 'console', 'api']) {
      const root = `libs/domains/decabill/areas/offers/${part}`;

      for (const file of ['project.json', 'package.json', 'README.md', 'LICENSE', 'src/index.ts']) {
        expect([part, file, tree.exists(`${root}/${file}`)]).toEqual([part, file, true]);
      }

      expect(created(tree, root).map(checkPlace).filter(Boolean)).toEqual([]);
    }

    expect(read(tree, `${BACKEND}/src/offers.area.ts`)).toContain("defineDecabillArea({\n  key: 'offers',\n})");
    expect(read(tree, `${CONSOLE}/src/index.ts`)).toBe("export { default } from './offers.area-ui';\n");
    expect(JSON.parse(read(tree, `${BACKEND}/project.json`))).toMatchObject({
      name: 'decabill-area-offers-backend',
      tags: ['domain:decabill', 'scope:backend', 'type:area', 'area:offers', 'license:agpl'],
    });
    expect(JSON.parse(read(tree, `${CONSOLE}/package.json`))).toMatchObject({
      name: '@decabill/offers-console',
      license: 'AGPL-3.0-or-later',
    });
    expect(JSON.parse(read(tree, 'tsconfig.base.json')).compilerOptions.paths).toEqual({
      '@decabill/offers': [`${BACKEND}/src/index.ts`],
      '@decabill/offers-console': [`${CONSOLE}/src/index.ts`],
      '@decabill/offers-api': ['libs/domains/decabill/areas/offers/api/src/index.ts'],
    });
  });

  it('keeps the interfaces of add-ons under the BUSL open', async () => {
    await contributorGenerator(tree, { key: 'acme', domain: 'decabill', parts: 'backend,api', license: 'busl' });

    const tagsOf = (part: string) =>
      JSON.parse(read(tree, `libs/domains/decabill/contributors/acme/${part}/project.json`)).tags;

    expect(tagsOf('backend')).toContain('license:busl');
    expect(tagsOf('api')).toContain('license:agpl');
  });

  it('gives a console part the only section for packages that its build accepts', async () => {
    await contributorGenerator(tree, { key: 'acme', domain: 'decabill', parts: 'backend,console', license: 'busl' });

    const packageOf = (part: string) =>
      JSON.parse(read(tree, `libs/domains/decabill/contributors/acme/${part}/package.json`));

    expect(packageOf('console').peerDependencies).toEqual({});
    expect(packageOf('backend')).not.toHaveProperty('peerDependencies');
  });

  it('knows the two backends of Agenstra and the contributors of several products', async () => {
    await contributorGenerator(tree, { key: 'opencode', domain: 'agenstra', parts: 'manager', family: 'provider' });
    await contributorGenerator(tree, { key: 'aws', domain: 'shared', parts: 'backend' });

    const manager = read(tree, 'libs/domains/agenstra/contributors/opencode/manager/src/opencode.contributor.ts');

    expect(manager).toContain("from '@forepath/agenstra/backend/util-contributor-host'");
    expect(manager).toContain("family: 'provider'");
    expect(read(tree, 'libs/domains/shared/contributors/aws/backend/src/aws.contributor.ts')).toContain(
      "import { defineContributor } from '@forepath/shared/backend/util-contributors'",
    );
  });

  it('creates areas that several products use in the shared domain', async () => {
    await areaGenerator(tree, { key: 'queues', domain: 'shared', parts: 'backend' });

    expect(tree.exists('libs/domains/shared/areas/queues/backend/src/queues.area.ts')).toBe(true);
  });

  it('refuses wrong names, parts, licenses and domains', async () => {
    const area = { key: 'offers', domain: 'decabill' };

    await expect(areaGenerator(tree, { ...area, key: 'Offers' })).rejects.toThrow('lower case');
    await expect(areaGenerator(tree, { ...area, domain: 'x' })).rejects.toThrow('does not exist');
    await expect(areaGenerator(tree, { ...area, parts: 'frontend' })).rejects.toThrow('Unknown part');
    await expect(areaGenerator(tree, { ...area, license: 'X' })).rejects.toThrow('Unknown license');
    await areaGenerator(tree, area);
    await expect(areaGenerator(tree, area)).rejects.toThrow('already exists');
  });
});

describe('file generator', () => {
  let tree: Tree;

  beforeEach(async () => {
    tree = createTree();
    await areaGenerator(tree, { key: 'offers', domain: 'decabill' });
  });

  it.each(Object.keys(FILE_KINDS))('creates a %s that fits the structure', async (kind) => {
    const before = new Set(created(tree, 'libs'));
    const { part, folder, ending } = FILE_KINDS[kind];

    await fileGenerator(tree, { kind, name: 'offer-issue', library: part === 'console' ? CONSOLE : BACKEND });

    const files = created(tree, 'libs').filter((file) => !before.has(file));

    expect(files.length).toBeGreaterThan(0);
    expect(files.map(checkPlace).filter(Boolean)).toEqual([]);
    expect(readLayout(tree).folders[folder].endings).toContain(ending);

    for (const file of files.filter(needsTest)) {
      expect(files).toContain(file.replace(/\.ts$/, '.spec.ts'));
    }
  });

  it('creates the test and the entry in the registration', async () => {
    await fileGenerator(tree, { kind: 'service', name: 'offer-issue', library: 'decabill-area-offers-backend' });
    await fileGenerator(tree, { kind: 'service', name: 'parser', library: BACKEND, topic: 'bank-import' });

    expect(read(tree, `${BACKEND}/src/services/offer-issue.service.ts`)).toContain('export class OfferIssueService {}');
    expect(tree.exists(`${BACKEND}/src/services/bank-import/parser.service.spec.ts`)).toBe(true);

    const registration = read(tree, `${BACKEND}/src/offers.area.ts`);

    expect(registration).toContain("import { ParserService } from './services/bank-import/parser.service';");
    expect(registration).toContain('providers: [OfferIssueService, ParserService]');
  });

  it('gives each component its folder and leaves the console registration alone', async () => {
    await fileGenerator(tree, { kind: 'component', name: 'offer-list', library: CONSOLE });
    await fileGenerator(tree, { kind: 'service', name: 'offers', library: CONSOLE });

    expect(tree.exists(`${CONSOLE}/src/components/offer-list/offer-list.component.html`)).toBe(true);
    expect(read(tree, `${CONSOLE}/src/offers.area-ui.ts`)).not.toContain('OffersService');
  });

  it('names a migration after its time', async () => {
    await fileGenerator(tree, { kind: 'migration', name: 'create-offers', library: BACKEND });
    expect(read(tree, `${BACKEND}/src/offers.area.ts`)).toMatch(/migrations: \[CreateOffers\d{13}\]/);
  });

  it('says so if the list is in another file', async () => {
    const warn = jest.spyOn(logger, 'warn').mockImplementation();
    const file = `${BACKEND}/src/offers.area.ts`;

    tree.write(file, read(tree, file).replace("'offers',", "'offers',\n  providers: OFFER_PROVIDERS,"));
    await fileGenerator(tree, { kind: 'service', name: 'a', library: BACKEND });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Enter AService in "providers" yourself'));
  });

  it('refuses what does not fit', async () => {
    const service = { kind: 'service', name: 'a', library: BACKEND };

    await expect(fileGenerator(tree, { ...service, kind: 'helper' })).rejects.toThrow('Unknown kind');
    await expect(fileGenerator(tree, { ...service, name: 'aB' })).rejects.toThrow('lower case');
    await expect(fileGenerator(tree, { ...service, library: 'libs/domains/x' })).rejects.toThrow('no library');
    await expect(fileGenerator(tree, { ...service, kind: 'entity', library: CONSOLE })).rejects.toThrow('belong');
    await expect(fileGenerator(tree, { ...service, kind: 'api-service' })).rejects.toThrow('belong');
    await fileGenerator(tree, service);
    await expect(fileGenerator(tree, service)).rejects.toThrow('already exists');
  });
});
