import { BadRequestException, ConflictException } from '@nestjs/common';

import { ComposeDocumentError } from '../compose/compose-document-error.utils';
import { TooManyPortsError } from '../compose/too-many-ports-error.utils';

import {
  assertNotRemoving,
  assertRoomFor,
  busySwarm,
  checkInput,
  customerErrors,
  isOwnedBy,
  serviceObjectId,
  stackCustomerOf,
} from './stack-checks.utils';

describe('stack-checks.utils', () => {
  it('refuses a name twice and too many stacks', () => {
    const stacks = Array.from({ length: 500 }, (_, index) => ({ name: `s${index}` })) as never[];

    expect(() => assertRoomFor('shop', stacks.slice(0, 1))).not.toThrow();
    expect(() => assertRoomFor('s0', stacks.slice(0, 1))).toThrow('already exists in this swarm');
    expect(() => assertRoomFor('shop', stacks)).toThrow('stacks are allowed per swarm');
  });

  it('compares add-on and reference of a stack', () => {
    const stack = { ownerModule: 'application-store', ownerRef: 'inst-1' } as never;

    expect(isOwnedBy(stack, { module: 'application-store', ref: 'inst-1' })).toBe(true);
    expect(isOwnedBy(stack, { module: 'application-store', ref: 'inst-2' })).toBe(false);
  });

  it('keeps stacks that are being removed from changes', () => {
    expect(() => assertNotRemoving({ state: 'removing' } as never)).toThrow(ConflictException);
    expect(() => assertNotRemoving({ state: 'deployed' } as never)).not.toThrow();
  });

  it('reads the variables once for the checks', () => {
    expect(checkInput("A='1'\n")).toMatchObject({ envText: "A='1'\n", env: [['A', '1']] });
  });

  it('only takes ids of Docker for services', () => {
    expect(serviceObjectId('nbl4cs7p7qqj1qsuy71vl6pmr')).toBe('nbl4cs7p7qqj1qsuy71vl6pmr');
    expect(() => serviceObjectId('x; reboot')).toThrow('Invalid service id');
  });

  it('counts the work for the customer of the swarm', () => {
    expect(stackCustomerOf({ userId: 'user-1' } as never)).toEqual({ customer: 'user-1' });
    expect(busySwarm()).toBeInstanceOf(ConflictException);
  });

  it('tells the customer about problems of the file only', async () => {
    const fail = async (error: Error) =>
      await customerErrors(() => {
        throw error;
      }).catch((thrown: unknown) => thrown);
    const other = new Error('no database');

    expect(await fail(new TooManyPortsError('many'))).toMatchObject({
      response: { code: 'CONTAINER_SWARM_TOO_MANY_PORTS' },
    });
    expect(await fail(new ComposeDocumentError('broken'))).toBeInstanceOf(BadRequestException);
    expect(await fail(other)).toBe(other);
  });
});
