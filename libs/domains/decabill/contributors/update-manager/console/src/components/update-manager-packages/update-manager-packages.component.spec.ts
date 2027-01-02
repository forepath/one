import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { UpdateManagerFacade } from '../../state/update-manager/update-manager.facade';
import {
  clickTestId,
  createUpdateManagerFacade,
  findByTestId,
  openManager,
  OVERVIEW,
} from '../../testing/update-manager.testing';
import type { UpdateManagerConfirmation } from '../../types/update-manager-tab.types';
import { UpdateManagerTabStore } from '../update-manager-tab/update-manager-tab.store';

import { UpdateManagerPackagesComponent } from './update-manager-packages.component';

describe('UpdateManagerPackagesComponent', () => {
  let facade: ReturnType<typeof createUpdateManagerFacade>;
  let fixture: ComponentFixture<UpdateManagerPackagesComponent>;

  beforeEach(() => {
    facade = createUpdateManagerFacade();
    TestBed.configureTestingModule({
      imports: [UpdateManagerPackagesComponent],
      providers: [UpdateManagerTabStore, { provide: UpdateManagerFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(UpdateManagerPackagesComponent);
    openManager(facade);
    fixture.detectChanges();
  });

  const listen = (): UpdateManagerConfirmation[] => {
    const asked: UpdateManagerConfirmation[] = [];

    fixture.componentInstance.confirmationRequested.subscribe((confirmation) => asked.push(confirmation));

    return asked;
  };
  const choose = (...names: string[]): void => {
    (fixture.componentInstance as unknown as { selectedUpdates: { set(names: string[]): void } }).selectedUpdates.set(
      names,
    );
    fixture.detectChanges();
  };

  it('shows the system manager with updates, held packages, automatic updates and history', () => {
    for (const id of [
      'update-manager-manager',
      'update-manager-updates',
      'update-manager-updates-table',
      'update-manager-held',
      'update-manager-automatic',
      'update-manager-history',
      'update-manager-upgrade-security',
    ]) {
      expect({ id, found: !!findByTestId(fixture, id) }).toEqual({ id, found: true });
    }

    // While the add-on is active its tooling cannot be removed from the tab.
    expect(findByTestId(fixture, 'update-manager-uninstall-tooling')).toBeNull();

    // Actions are icon-only (label as title / aria-label).
    for (const id of [
      'update-manager-upgrade-all',
      'update-manager-upgrade-security',
      'update-manager-check',
      'update-manager-reboot',
    ]) {
      const button = findByTestId(fixture, id);

      expect({ id, text: button?.textContent?.trim() }).toEqual({ id, text: '' });
      expect(button?.querySelector('i.bi')).toBeTruthy();
    }
  });

  it('only shows what belongs to the system for the manager of the system', () => {
    openManager(facade, { ...OVERVIEW, systemManager: null });
    fixture.detectChanges();

    expect(findByTestId(fixture, 'update-manager-updates')).not.toBeNull();
    expect(findByTestId(fixture, 'update-manager-automatic')).toBeNull();
    expect(findByTestId(fixture, 'update-manager-reboot')).toBeNull();
  });

  it('asks before upgrades and reboots', () => {
    const asked = listen();

    clickTestId(fixture, 'update-manager-upgrade-all');
    clickTestId(fixture, 'update-manager-upgrade-security');
    clickTestId(fixture, 'update-manager-reboot');
    expect(asked.map(({ danger }) => danger)).toEqual([false, false, true]);
    expect(asked[0].message).toBe(
      'Installs all 2 pending APT (Debian packages) updates. Services may restart during the upgrade.',
    );
    expect(facade.startTask).not.toHaveBeenCalled();

    asked.forEach(({ run }) => run());
    expect(facade.startTask.mock.calls).toEqual([
      ['upgrade:apt:all', { kind: 'upgrade', manager: 'apt', scope: 'all' }],
      ['upgrade:apt:security', { kind: 'upgrade', manager: 'apt', scope: 'security' }],
    ]);
    expect(facade.reboot).toHaveBeenCalledTimes(1);
  });

  it('upgrades or holds the selected packages', () => {
    const asked = listen();

    choose('openssl', 'curl');
    clickTestId(fixture, 'update-manager-upgrade-selected');
    clickTestId(fixture, 'update-manager-hold-selected');
    asked.forEach(({ run }) => run());

    expect(asked[0].message).toBe('Upgrades 2 selected packages: openssl, curl.');
    expect(facade.startTask.mock.calls).toEqual([
      ['upgrade:apt:packages', { kind: 'upgrade', manager: 'apt', scope: 'packages', packages: ['openssl', 'curl'] }],
      ['hold:apt', { kind: 'hold', manager: 'apt', packages: ['openssl', 'curl'], hold: true }],
    ]);
  });

  it('releases a held package and passes on what the dialog needs', () => {
    const requested = jest.fn();

    fixture.componentInstance.packagesRequested.subscribe(requested);
    clickTestId(fixture, 'update-manager-release');
    clickTestId(fixture, 'update-manager-check');
    clickTestId(fixture, 'update-manager-open-install');
    clickTestId(fixture, 'update-manager-open-remove');

    expect(facade.startTask.mock.calls).toEqual([
      ['unhold:apt:curl', { kind: 'hold', manager: 'apt', packages: ['curl'], hold: false }],
      ['refresh:apt', { kind: 'refresh', manager: 'apt' }],
    ]);
    expect(requested.mock.calls).toEqual([[{ mode: 'install', manager: 'apt' }], [{ mode: 'remove', manager: 'apt' }]]);
  });

  it('saves the automatic updates once they are changed', () => {
    const save = (): HTMLButtonElement | null | undefined =>
      findByTestId(fixture, 'update-manager-automatic-save')?.querySelector('button');

    expect(save()?.disabled).toBe(true);

    TestBed.inject(UpdateManagerTabStore).automaticMode.set('all');
    fixture.detectChanges();
    save()?.click();
    expect(facade.startTask).toHaveBeenCalledWith('automatic-updates', { kind: 'automatic-updates', mode: 'all' });
  });
});
