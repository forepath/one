import type { BillingCapabilities, CapabilitiesSource } from '@decabill/platform-api';
import { Injectable } from '@nestjs/common';

import { FilesApiService } from './files-api.service';

/** Tells the console whether files are signed. */
@Injectable()
export class FilesCapabilitiesService implements CapabilitiesSource {
  constructor(private readonly files: FilesApiService) {}

  listCapabilities(): Partial<BillingCapabilities> {
    return { fileSigningEnabled: this.files.isSigningEnabled() };
  }
}
