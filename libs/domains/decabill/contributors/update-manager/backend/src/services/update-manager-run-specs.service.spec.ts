import { BadRequestException } from '@nestjs/common';

import { ITEM, OWNER, SUB, UpdateManagerTestServices } from '../testing/update-manager-services.testing';

describe('UpdateManagerRunSpecsService', () => {
  it('validates package names and capabilities', async () => {
    const { service } = new UpdateManagerTestServices();

    await expect(
      service.installPackages(SUB, ITEM, { manager: 'apt', packages: ['curl;id'] }, { userId: OWNER }),
    ).rejects.toThrow('Invalid package name');
    await expect(
      service.installPackages(SUB, ITEM, { manager: 'flatpak', packages: ['org.a.B'] }, { userId: OWNER }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.upgrade(SUB, ITEM, { manager: 'snap', scope: 'security' }, { userId: OWNER }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.upgrade(SUB, ITEM, { manager: 'apt', scope: 'packages' }, { userId: OWNER })).rejects.toThrow(
      'Select at least one package',
    );
  });

  it('protects base packages and the packages of other active add-ons from removal', async () => {
    const { service } = new UpdateManagerTestServices({
      moduleKeys: ['update-manager', 'container-manager', 'antivirus'],
    });

    await expect(
      service.removePackages(SUB, ITEM, { manager: 'apt', packages: ['openssh-server'] }, { userId: OWNER }),
    ).rejects.toThrow('Protected packages cannot be removed: openssh-server');
    await expect(
      service.removePackages(
        SUB,
        ITEM,
        { manager: 'apt', packages: ['docker-ce', 'clamav-daemon'] },
        { userId: OWNER },
      ),
    ).rejects.toThrow('docker-ce, clamav-daemon');
    await expect(
      service.removePackages(SUB, ITEM, { manager: 'dnf', packages: ['kernel-core'] }, { userId: OWNER }),
    ).rejects.toThrow('kernel-core');
  });

  it('allows Docker removal when the Container Manager is not active', async () => {
    const { service, nodeExecution } = new UpdateManagerTestServices();

    await service.removePackages(SUB, ITEM, { manager: 'apt', packages: ['docker-ce'] }, { userId: OWNER });

    expect(nodeExecution.exec).toHaveBeenCalled();
  });

  it('passes the protected packages to install and upgrade tasks (host dry run)', async () => {
    const { service, nodeExecution } = new UpdateManagerTestServices({
      moduleKeys: ['update-manager', 'container-manager'],
    });

    await service.installPackages(SUB, ITEM, { manager: 'apt', packages: ['sysvinit-core'] }, { userId: OWNER });

    const command = nodeExecution.exec.mock.calls[0][1] as string;
    const script = Buffer.from(/printf '%s' '([A-Za-z0-9+/=]+)'/.exec(command)?.[1] ?? '', 'base64').toString('utf-8');

    expect(script).toContain("apt-get -s install 'sysvinit-core'");
    expect(script).toMatch(/grep -Ex '\^\(.*openssh-server.*docker-ce/);
  });

  it('refuses package names with a trailing - (apt would remove them)', async () => {
    const { service } = new UpdateManagerTestServices();

    await expect(
      service.installPackages(SUB, ITEM, { manager: 'apt', packages: ['openssh-server-'] }, { userId: OWNER }),
    ).rejects.toThrow('Invalid package name');
    await expect(
      service.upgrade(SUB, ITEM, { manager: 'apt', scope: 'packages', packages: ['systemd-'] }, { userId: OWNER }),
    ).rejects.toThrow('Invalid package name');
  });
});
