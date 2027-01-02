import { createReadStream, type ReadStream } from 'node:fs';
import { join } from 'node:path';

import type { AnnouncedConsolePart } from '@forepath/packages-api';
import type { ContributorPackage } from '@forepath/shared/backend/util-contributor-packages';
import { CONTRIBUTOR_MANIFEST_FILE, CONTRIBUTOR_SIGNATURE_FILE } from '@forepath/shared/shared/util-release-signing';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { LOADED_PACKAGES } from '../constants/packages.tokens';

const SIGNED_LIST: readonly string[] = [CONTRIBUTOR_MANIFEST_FILE, CONTRIBUTOR_SIGNATURE_FILE];

/** Console parts of the packages that run. Everything else in a package stays on the server. */
@Injectable()
export class ConsolePartsService {
  constructor(@Inject(LOADED_PACKAGES) private readonly packages: readonly ContributorPackage[]) {}

  list(): AnnouncedConsolePart[] {
    return this.packages.flatMap(({ key, checksum, official, state, console: part }) =>
      state === 'loaded' && part && key && checksum ? [{ key, checksum, isOfficial: official }] : [],
    );
  }

  /** Opens a file of the console part. Only names from the list are accepted, so the path cannot leave the package. */
  openFile(checksum: string, path: string): ReadStream {
    const part = this.packages.find((entry) => entry.state === 'loaded' && entry.checksum === checksum)?.console;

    if (!part || !(part.files.includes(path) || SIGNED_LIST.includes(path))) {
      throw new NotFoundException('There is no such file');
    }

    return createReadStream(join(part.folder, path));
  }
}
