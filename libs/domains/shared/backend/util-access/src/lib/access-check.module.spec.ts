import { Controller, Get, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AccessCheckModule, allowMissingMarking } from './access-check.module';
import { SignedIn } from './access.decorators';

@SignedIn()
@Controller('offers')
class OffersController {
  @Get()
  list(): void {}
}

@Controller('forgotten')
class ForgottenController {
  @Get()
  list(): void {}
}

@Controller('external')
class ExternalController {
  @Get()
  list(): void {}
}

const start = async (controller: new () => object): Promise<void> => {
  const module = await Test.createTestingModule({ imports: [AccessCheckModule], controllers: [controller] }).compile();

  await module.init();
  await module.close();
};

describe('AccessCheckModule', () => {
  it('lets the application start if every route says who it is for', async () => {
    await expect(start(OffersController)).resolves.toBeUndefined();
  });

  it('stops the start otherwise and names the route', async () => {
    await expect(start(ForgottenController)).rejects.toThrow('GET /forgotten (ForgottenController.list)');
  });

  it('only warns about an external package from the time before the markings', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    allowMissingMarking([ExternalController]);

    await expect(start(ExternalController)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('GET /external (ExternalController.list)'));
  });
});
