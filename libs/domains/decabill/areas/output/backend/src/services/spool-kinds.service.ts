import { SPOOL_KINDS, type SpoolJobKind, type SpoolKind, type SpoolKindHandler } from '@decabill/output-api';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

/** Who creates or sends what. The areas bring their own kinds. */
@Injectable()
export class SpoolKindsService {
  constructor(
    private readonly registrations: Registrations,
    private readonly moduleRef: ModuleRef,
  ) {}

  find(kind: SpoolJobKind): SpoolKind | null {
    return this.list().find((entry) => entry.kind === kind) ?? null;
  }

  findHandler(kind: SpoolJobKind): SpoolKindHandler<Buffer> | null {
    const found = this.find(kind);

    return found ? this.moduleRef.get<SpoolKindHandler<Buffer>>(found.handler, { strict: false }) : null;
  }

  private list(): SpoolKind[] {
    return this.registrations.contributions(SPOOL_KINDS).map(({ value }) => value);
  }
}
