import type { InstalledPackage } from '@forepath/packages-api';
import type { ContributorPackage, PackageConfirmations } from '@forepath/shared/backend/util-contributor-packages';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { LOADED_PACKAGES, PACKAGE_CONFIRMATIONS } from '../constants/packages.tokens';

const needsConfirmation = ({ unconfirmed, checksum }: ContributorPackage, confirmed: ReadonlySet<string>): boolean =>
  unconfirmed && checksum !== undefined && !confirmed.has(checksum);

@Injectable()
export class PackagesService {
  constructor(
    @Inject(LOADED_PACKAGES) private readonly packages: readonly ContributorPackage[],
    @Inject(PACKAGE_CONFIRMATIONS) private readonly confirmations: PackageConfirmations,
  ) {}

  async list(): Promise<InstalledPackage[]> {
    const confirmed = await this.confirmations.list();

    return this.packages.map((entry) => {
      const isWaiting = needsConfirmation(entry, confirmed);

      return {
        key: entry.key ?? null,
        name: entry.name,
        displayName: entry.displayName,
        version: entry.version ?? null,
        publisher: entry.publisher ?? null,
        state: entry.state,
        signature: entry.signature ?? null,
        isOfficial: entry.official,
        needsConfirmation: isWaiting,
        isRestartNeeded: entry.state === 'waiting' && !isWaiting,
        checksum: entry.checksum ?? null,
        publicRoutes: [...entry.publicRoutes],
        problem: entry.reason ?? null,
      };
    });
  }

  /** Only for the files that the administrator has seen. Returns what was confirmed. */
  async confirm(checksum: string, userId?: string): Promise<ContributorPackage> {
    const entry = this.packages.find((candidate) => candidate.unconfirmed && candidate.checksum === checksum);

    if (!entry) throw new NotFoundException('No package with this checksum waits for a confirmation');

    await this.confirmations.add(checksum, userId);

    return entry;
  }
}
