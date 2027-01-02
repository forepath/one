import { TestBed } from '@angular/core/testing';

import { findByTestId, OVERVIEW } from '../../testing/backup-manager.testing';
import type { BackupContentOptions, BackupServiceOverview } from '../../types/backup-manager.types';
import { planForm } from '../../utils/backup-plan-form.utils';

import { BackupPlanContentsComponent } from './backup-plan-contents.component';

const OPTIONS: BackupContentOptions = {
  projects: [
    { name: 'shop', owner: null, running: true },
    { name: 'proxy', owner: null, running: true },
  ],
  volumes: [{ name: 'shop_db', inUse: true }],
  applications: [{ id: 'app-1', name: 'Shop', project: 'shop' }],
};

describe('BackupPlanContentsComponent', () => {
  function setup(overview: Partial<BackupServiceOverview>, options: BackupContentOptions | null, selection = true) {
    const fixture = TestBed.createComponent(BackupPlanContentsComponent);
    const form = { ...planForm(null), entireServer: selection ? 'false' : 'true' } as ReturnType<typeof planForm>;

    form.volumes = ['gone'];
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('overview', { ...OVERVIEW, ...overview });
    fixture.componentRef.setInput('options', options);
    fixture.detectChanges();

    return { fixture, form, contents: fixture.componentInstance };
  }

  const shown = (): string[] =>
    ['paths', 'applications', 'projects', 'volumes', 'excludes'].filter((part) => findByTestId(`backup-plan-${part}`));

  it('offers only what the service has', () => {
    setup({ containerManager: true, applicationStore: true }, OPTIONS);
    expect(shown()).toEqual(['paths', 'applications', 'projects', 'volumes', 'excludes']);
    TestBed.resetTestingModule();
    setup({}, null);
    expect(shown()).toEqual(['paths', 'excludes']);
    TestBed.resetTestingModule();
    setup({ containerManager: true }, OPTIONS, false);
    expect(shown()).toEqual(['excludes']);
  });

  it('keeps chosen entries that no longer exist', () => {
    const { contents } = setup({ containerManager: true }, OPTIONS);

    expect(contents.volumeItems().map(({ id }) => id)).toEqual(['shop_db', 'gone']);
  });

  it('offers the projects of applications as applications only', () => {
    const { contents } = setup({ containerManager: true, applicationStore: true }, OPTIONS);

    expect(contents.applicationItems().map(({ id }) => id)).toEqual(['app-1']);
    expect(contents.projectItems().map(({ id }) => id)).toEqual(['proxy']);
  });

  it('asks for the longest pause only when containers are paused', () => {
    const { fixture, form } = setup({}, null);

    expect(findByTestId('backup-plan-max-pause')).toBeNull();
    form.containers = 'pause';
    fixture.componentRef.setInput('form', { ...form });
    fixture.detectChanges();
    expect(findByTestId('backup-plan-max-pause')).not.toBeNull();
  });
});
