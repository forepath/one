import { Controller, type DynamicModule, forwardRef, Get, Module } from '@nestjs/common';
import { WebSocketGateway } from '@nestjs/websockets';

import { collectAccess } from './access-tree';
import { LiveConnection, SignedIn } from './access.decorators';

@SignedIn()
@Controller('a')
class AController {
  @Get()
  get(): void {}
}

@SignedIn()
@Controller('b')
class BController {
  @Get()
  get(): void {}
}

@LiveConnection({ access: 'admin' })
@WebSocketGateway({ namespace: 'socket/b' })
class BGateway {}

@Module({ controllers: [AController], imports: [forwardRef(() => RootModule)] })
class AModule {}

@Module({
  providers: [
    { provide: 'gateway', useClass: BGateway },
    { provide: 'value', useValue: 1 },
  ],
})
class BModule {
  static register(): DynamicModule {
    return { module: BModule, controllers: [BController], imports: [AModule], providers: [BGateway] };
  }
}

@Module({ imports: [AModule, Promise.resolve(BModule.register())] })
class RootModule {}

describe('collectAccess', () => {
  it('finds everything that the modules of an application bring, each part once', async () => {
    const { routes, live } = await collectAccess(RootModule);

    expect(routes.map(({ route }) => route)).toEqual(['GET /a', 'GET /b']);
    expect(live.map(({ namespace }) => namespace)).toEqual(['socket/b']);
  });
});
