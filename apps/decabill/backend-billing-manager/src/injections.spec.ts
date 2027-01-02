import { Inject, Injectable, Module, Optional } from '@nestjs/common';

import { AppModule } from './app/app.module';
import { createRegistrations } from './registrations';
import { findMissingInjections } from './testing/missing-injections.testing';

@Injectable()
class HiddenService {}

@Injectable()
class AskingService {
  constructor(
    readonly hidden: HiddenService,
    @Inject('TOKEN') readonly token: unknown,
    @Optional() @Inject('OTHER') readonly other?: unknown,
  ) {}
}

@Module({ providers: [HiddenService] })
class HidingModule {}

@Module({ imports: [HidingModule], providers: [AskingService, { provide: 'TOKEN', useValue: 1 }] })
class AskingModule {}

describe('dependencies of the application', () => {
  it('are reported when a module does not export them', async () => {
    const { missing } = await findMissingInjections({ module: AskingModule });

    expect(missing).toEqual(['AskingModule: AskingService needs HiddenService']);
  });

  // Unit tests create services themselves, so only this shows that the application would not start.
  it('are all there', async () => {
    const { checked, missing } = await findMissingInjections(AppModule.register([], createRegistrations()));

    expect(missing).toEqual([]);
    expect(checked).toBeGreaterThan(5000);
  }, 120_000);
});
