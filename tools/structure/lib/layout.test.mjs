import assert from 'node:assert/strict';
import { test } from 'node:test';

import layoutModule from './layout.cjs';

const { checkPlace, classNameFor, layout, locate, needsTest } = layoutModule;
const backend = (file) =>
  checkPlace(`libs/domains/decabill/areas/offers/backend/src/${file}`);
const ui = (file) =>
  checkPlace(
    `/work/libs/domains/decabill/contributors/antivirus/console/src/${file}`,
  );

test('finds the area, the contributor and the part of a file', () => {
  assert.deepEqual(
    locate(
      'libs/domains/agenstra/areas/agents/manager/src/services/a.service.ts',
    ),
    {
      domain: 'agenstra',
      kind: 'areas',
      key: 'agents',
      partName: 'manager',
      part: 'backend',
      inside: 'services/a.service.ts',
    },
  );
  assert.equal(
    locate('C:\\work\\libs\\domains\\a\\areas\\b\\api\\src\\index.ts').inside,
    'index.ts',
  );
  assert.equal(
    locate('libs/domains/shared/backend/util-queue/src/index.ts'),
    undefined,
  );
  assert.equal(
    checkPlace('libs/domains/shared/backend/util-queue/src/any.thing.ts'),
    undefined,
  );
});

test('accepts files in their folder', () => {
  for (const file of [
    'index.ts',
    'offers.area.ts',
    'offers.area.spec.ts',
    'services/offer-issue.service.ts',
    'services/bank-import/parser.service.spec.ts',
    'migrations/1830000000000-create-offers.ts',
    'i18n/de.json',
  ]) {
    assert.equal(backend(file), undefined, file);
  }

  for (const file of [
    'antivirus.contributor-ui.ts',
    'pages/scans/scans.component.html',
    'pages/scans.routes.ts',
    'state/scans/scans.facade.ts',
    'state/scans/index.ts',
    'components/reports/scan-list/scan-list.component.ts',
  ]) {
    assert.equal(ui(file), undefined, file);
  }

  assert.equal(
    checkPlace('libs/domains/decabill/areas/offers/api/src/offers.api.ts'),
    undefined,
  );
  assert.equal(
    checkPlace('libs/domains/decabill/areas/offers/backend/project.json'),
    undefined,
  );
});

test('says where a wrong file belongs', () => {
  assert.match(backend('offer-format.ts'), /top level/);
  assert.match(backend('helpers/a.utils.ts'), /"helpers" is not allowed/);
  assert.match(
    backend('controllers/offer.service.ts'),
    /belongs in "services\/"/,
  );
  assert.match(backend('services/offer.helper.ts'), /end in .service.ts/);
  assert.match(backend('services/a/b/offer.service.ts'), /nested too deeply/);
  assert.match(backend('services/Offers/offer.service.ts'), /lower case/);
  assert.match(backend('services/OfferIssue.service.ts'), /lower case/);
  assert.match(backend('services/index.ts'), /end in/);
  assert.match(
    backend('migrations/create.ts'),
    /1830000000000-create-offers.ts/,
  );
  assert.match(
    backend('migrations/1830000000000-create-offers.spec.ts'),
    /never have a test/,
  );
  assert.match(
    ui('components/scan-list.component.ts'),
    /components\/scan-list\/scan-list.component.ts/,
  );
  assert.match(
    ui('repositories/a.repository.ts'),
    /not allowed in the console part/,
  );
  assert.match(
    checkPlace('libs/domains/decabill/areas/offers/frontend/src/index.ts'),
    /no part of an area/,
  );
});

test('knows which files need a test', () => {
  const needs = (file) =>
    needsTest(`libs/domains/decabill/contributors/x/backend/src/${file}`);

  assert.equal(needs('services/a.service.ts'), true);
  assert.equal(needs('contributions/x.addon.ts'), true);
  assert.equal(needs('services/a.service.spec.ts'), false);
  assert.equal(needs('entities/a.entity.ts'), false);
  assert.equal(needsTest('apps/a/src/b.service.ts'), false);
});

test('derives the name of the class from the file', () => {
  assert.equal(classNameFor('offer-issue.service.ts'), 'OfferIssueService');
  assert.equal(classNameFor('x.action-source.ts'), 'XActionSource');
});

test('describes only folders that exist', () => {
  for (const { folders } of Object.values(layout.parts)) {
    for (const folder of folders) assert.ok(layout.folders[folder], folder);
  }

  const used = new Set(
    Object.values(layout.parts).flatMap(({ folders }) => folders),
  );

  assert.deepEqual(
    Object.keys(layout.folders).filter((folder) => !used.has(folder)),
    [],
  );
});
