import { firstValueFrom, of, throwError } from 'rxjs';

import type { PackagesService } from '../../services/packages.service';
import { createTestPackage } from '../../testing/packages.testing';

import { PackagesActions } from './packages.actions';
import { packagesEffects } from './packages.effects';

describe('effects of the packages', () => {
  const service = (answers: Partial<PackagesService>) => answers as PackagesService;
  const offline = () => throwError(() => new Error('offline'));

  it('loads the packages, also after one was confirmed', async () => {
    const packages = [createTestPackage()];

    for (const action of [PackagesActions.loadPackages(), PackagesActions.confirmPackageSuccess()]) {
      await expect(
        firstValueFrom(packagesEffects.loadPackages(of(action), service({ listPackages: () => of(packages) }))),
      ).resolves.toEqual(PackagesActions.loadPackagesSuccess({ packages }));
    }

    await expect(
      firstValueFrom(
        packagesEffects.loadPackages(of(PackagesActions.loadPackages()), service({ listPackages: offline })),
      ),
    ).resolves.toEqual(PackagesActions.loadPackagesFailure({ error: 'offline' }));
  });

  it('confirms the files that were shown', async () => {
    const action = of(PackagesActions.confirmPackage({ checksum: 'abc' }));
    const confirmPackage = jest.fn(() => of(undefined));

    await expect(firstValueFrom(packagesEffects.confirmPackage(action, service({ confirmPackage })))).resolves.toEqual(
      PackagesActions.confirmPackageSuccess(),
    );
    expect(confirmPackage).toHaveBeenCalledWith({ checksum: 'abc' });
    await expect(
      firstValueFrom(packagesEffects.confirmPackage(action, service({ confirmPackage: offline }))),
    ).resolves.toEqual(PackagesActions.confirmPackageFailure({ error: 'offline' }));
  });

  it('tells the administrator what happened', () => {
    const notify = { success: jest.fn(), error: jest.fn() };
    const actions = of(
      PackagesActions.confirmPackageSuccess(),
      PackagesActions.confirmPackageFailure({ error: 'offline' }),
    ) as never;

    packagesEffects.reportSuccess(actions, notify as never).subscribe();
    packagesEffects.reportFailure(actions, notify as never).subscribe();

    expect(notify.success).toHaveBeenCalledWith('The package is confirmed.');
    expect(notify.error).toHaveBeenCalledWith('offline');
  });
});
