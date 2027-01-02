import { Injectable, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { live } from './live';
import { LiveRegistry } from './live-registry.service';
import { LiveModule } from './live.module';
import type { LiveAccess } from './live.types';

@Injectable()
class InvoicesRepository {}

@Module({ providers: [InvoicesRepository], exports: [InvoicesRepository] })
class DataModule {}

@Injectable()
class Access implements LiveAccess {
  constructor(readonly invoices: InvoicesRepository) {}

  canReadAll(): boolean {
    return true;
  }

  async readersOf(): Promise<ReadonlyMap<string, readonly string[]>> {
    return new Map();
  }
}

const INVOICES = live('invoices', { access: Access, scope: 'invoices:read' });
const root = LiveModule.forRoot({
  applicationId: 'test',
  scopeOfConnection: () => ({ scopeKey: 'acme' }),
  currentScope: () => 'acme',
  runInScope: (_scope, task) => task(),
});

describe('LiveModule', () => {
  it('knows the areas with their read rule', async () => {
    const module = await Test.createTestingModule({
      imports: [root, LiveModule.forArea([INVOICES], [DataModule])],
    }).compile();

    await module.init();

    const registered = module.get(LiveRegistry).find('invoices');

    expect(registered?.definition).toBe(INVOICES);
    expect((registered?.access as Access).invoices).toBeInstanceOf(InvoicesRepository);
    await module.close();
  });

  it('stops the start if two areas use the same name', async () => {
    const module = await Test.createTestingModule({
      imports: [
        root,
        LiveModule.forArea([INVOICES], [DataModule]),
        LiveModule.forArea([live('invoices', { access: Access, scope: 'x' })], [DataModule]),
      ],
    }).compile();

    await expect(module.init()).rejects.toThrow('declared twice');
  });
});
