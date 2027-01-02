import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';

import { CONTRIBUTOR_UIS } from './contributor-uis';

const readLines = (path: string): string[] => readFileSync(join(__dirname, path), 'utf8').trim().split('\n');

describe('CONTRIBUTOR_UIS', () => {
  // Written by the backend: UPDATE_CONSOLE_ENTRIES=true with its `contributors.spec.ts`.
  const announced = readLines('../../../backend-billing-manager/console-entries.txt');

  it('have exactly the tabs that the backend announces', () => {
    const tabs = CONTRIBUTOR_UIS.flatMap(({ key, contributes = [] }) =>
      contributes
        .filter(({ type }) => type === serviceTabUi.id)
        .map(({ value }) => `tab ${key} ${(value as { id: string }).id}`),
    ).sort();

    expect(tabs).toEqual(announced.filter((line) => line.startsWith('tab ')));
  });

  it('have every page that the backend puts into the sidebar', () => {
    const pages = readLines('../../page-list.txt').map((line) => line.split(':')[0]);
    const missing = announced
      .filter((line) => line.startsWith('page '))
      .filter((line) => !pages.includes(line.split(' ')[2]));

    expect(missing).toEqual([]);
  });

  it('name and link exactly the records that the backend finds', () => {
    const records = CONTRIBUTOR_UIS.flatMap(({ key, quickSearch }) =>
      Object.keys(quickSearch?.() ?? {}).map((type) => `record ${key} ${type}`),
    ).sort();

    expect(records).toEqual(announced.filter((line) => line.startsWith('record ')));
  });
});
