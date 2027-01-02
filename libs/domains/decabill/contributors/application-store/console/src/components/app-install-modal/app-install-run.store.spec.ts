import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { api, containers, navigate, notify, settle, setup } from '../../testing/application-store-views.testing';
import {
  app,
  envField,
  installation,
  PREVIEW,
  stackVolume,
  template,
  withEntry,
} from '../../testing/application-store.testing';
import { AppVolumeQuestionsStore } from '../app-installations-table/app-volume-questions.store';

import { AppInstallChoiceStore } from './app-install-choice.store';
import { AppInstallRunStore } from './app-install-run.store';

const SERVER = { subscriptionId: 'sub-1', itemId: 'item-1' };

describe('AppInstallRunStore', () => {
  let choice: AppInstallChoiceStore;
  let run: AppInstallRunStore;
  const finished = jest.fn();

  beforeEach(() => {
    setup([AppInstallChoiceStore, AppInstallRunStore, AppVolumeQuestionsStore]);
    api['swarmOverview'].mockReturnValue(of(withEntry()));
    choice = TestBed.inject(AppInstallChoiceStore);
    run = TestBed.inject(AppInstallRunStore);
    run.finished.subscribe(finished);
  });

  it('does nothing before something is chosen', () => {
    run.install();
    run.customize();
    run.installAnyway();

    expect([api['preview'], api['install']].map((call) => call.mock.calls.length)).toEqual([0, 0]);
  });

  it('installs on a server at once', () => {
    choice.reset(app(), SERVER, false);
    run.install();

    expect(api['install']).toHaveBeenCalledWith(SERVER, expect.objectContaining({ app: 'wiki' }), false);
    expect(finished).toHaveBeenCalledWith(installation());
    expect(notify.success).toHaveBeenCalledWith(run.t.started);
  });

  it('shows why it was refused and lets the customer try again', () => {
    api['install'].mockReturnValueOnce(throwError(() => ({ error: { message: 'name taken' } })));
    choice.reset(app(), SERVER, false);
    run.install();
    expect([choice.error(), run.busy(), finished.mock.calls.length]).toEqual(['name taken', false, 0]);
    run.install();
    expect([choice.error(), finished.mock.calls.length]).toEqual([null, 1]);
  });

  it('stops once for earlier data with new passwords, and forgets that with the next application', () => {
    const secret = envField('PASSWORD', { secret: true, generated: true });

    api['template'].mockReturnValue(of(template({ env: [secret] })));
    api['preview'].mockReturnValue(of({ ...PREVIEW, volumes: [stackVolume({ isNew: false, fixed: true })] }));
    choice.reset(app(), { swarmId: 'swarm-1' }, false);
    run.install();
    expect(run.keptData()?.fields.map(({ key }) => key)).toEqual(['PASSWORD']);
    run.installAnyway();
    expect(api['install']).toHaveBeenCalledTimes(1);
    run.install();
    expect(api['install']).toHaveBeenCalledTimes(2);
    run.reset();
    run.install();
    expect(run.keptData()).not.toBeNull();
  });

  it('hands the files over to the Containers add-on, for staff in their area', async () => {
    choice.reset(app(), SERVER, true);
    run.customize();
    await settle();

    expect(containers.offerProject).toHaveBeenCalledWith(expect.objectContaining({ ...SERVER, name: 'docs' }));
    expect(finished).toHaveBeenCalledWith(null);
    expect(navigate.mock.calls[0][0][0]).toBe('/administration');
  });
});
