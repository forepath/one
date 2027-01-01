import { Controller, Get, Post, SetMetadata, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { SubscribeMessage, WebSocketGateway } from '@nestjs/websockets';

import { describeController, describeGateway, findAccessProblems, formatAccessList, isGateway } from './access-list';
import { REQUIRE_PASSWORD_SESSION_KEY, REQUIRE_SCOPES_KEY, USERS_ROLES_KEY } from './access.constants';
import { LiveConnection, Public, ServiceAccess, SignedIn } from './access.decorators';

class OwnGuard {
  canActivate = (): boolean => true;
}

@SignedIn()
@Controller(['offers', 'old/offers'])
class OffersController {
  @Get(':id')
  @SetMetadata(REQUIRE_SCOPES_KEY, ['offers:read'])
  get(): void {}

  @Post()
  @SetMetadata(USERS_ROLES_KEY, ['admin', 'manager'])
  @UseGuards(OwnGuard)
  create(): void {}

  @Post('tokens')
  @SetMetadata(REQUIRE_PASSWORD_SESSION_KEY, true)
  createToken(): void {}

  @Get('terms')
  @Public({ reason: 'Shown on the website', protectedBy: 'only published terms' })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  terms(): void {}

  @Post('hook')
  @ServiceAccess('signature')
  hook(): void {}

  helper(): void {}
}

@Controller('forgotten')
class ForgottenController {
  @Get()
  list(): void {}

  @Get('open')
  @Public({ reason: '', protectedBy: '' })
  open(): void {}
}

@ServiceAccess()
@Controller()
class ManagerController {
  @Get('/agents/')
  list(): void {}
}

@LiveConnection({ access: 'signedIn', inbound: { watch: ['offers:read'] }, outbound: { changed: [] } })
@WebSocketGateway({ namespace: 'socket/offers' })
class OffersGateway {
  @SubscribeMessage('watch')
  watch(): void {}

  @SubscribeMessage('edit')
  edit(): void {}
}

@WebSocketGateway({ namespace: 'socket/forgotten' })
class ForgottenGateway {}

describe('access list', () => {
  it('reads who may call each route', () => {
    const byRoute = new Map(describeController(OffersController).map((route) => [route.route, route]));

    expect(byRoute.size).toBe(10);
    expect(byRoute.get('GET /offers/:id')).toMatchObject({ access: 'signedIn', scopes: ['offers:read'] });
    expect(byRoute.get('GET /old/offers/:id')?.handler).toBe('OffersController.get');
    expect(byRoute.get('POST /offers')).toMatchObject({
      access: 'admin',
      roles: ['admin', 'manager'],
      guards: ['OwnGuard'],
    });
    expect(byRoute.get('POST /offers/tokens')?.access).toBe('interactive');
    expect(byRoute.get('GET /offers/terms')).toMatchObject({ access: 'public', limit: '5 per 60 s' });
    expect(byRoute.get('POST /offers/hook')).toMatchObject({ access: 'service', open: { protectedBy: 'signature' } });
    expect(describeController(ManagerController)).toMatchObject([{ route: 'GET /agents', access: 'service' }]);
  });

  it('accepts routes that say who they are for', () => {
    expect(
      findAccessProblems([...describeController(OffersController), ...describeController(ManagerController)]),
    ).toEqual([]);
  });

  it('reports a route without access and a public route without a reason', () => {
    const problems = findAccessProblems(describeController(ForgottenController));

    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('GET /forgotten (ForgottenController.list) does not say who may call it');
    expect(problems[1]).toContain('GET /forgotten/open');
  });

  it('reads live connections and reports messages without a permission', () => {
    expect(isGateway(OffersGateway)).toBe(true);
    expect(isGateway(OffersController)).toBe(false);

    const live = [describeGateway(OffersGateway), describeGateway(ForgottenGateway)];

    expect(live[0]).toMatchObject({ namespace: 'socket/offers', access: 'signedIn', outbound: { changed: [] } });
    expect(findAccessProblems([], live)).toEqual([
      'socket/offers (OffersGateway) does not say which permission the message "edit" needs',
      'socket/forgotten (ForgottenGateway) does not say who may connect. Add @LiveConnection',
    ]);
  });

  it('writes one sorted line per route and message', () => {
    expect(
      formatAccessList(
        [...describeController(OffersController), ...describeController(ForgottenController)],
        [describeGateway(OffersGateway)],
      )
        .split('\n')
        .filter((line) => !line.includes('/old/')),
    ).toEqual([
      'GET /forgotten/open: public',
      'GET /forgotten: MISSING',
      'GET /offers/:id: signedIn, scopes offers:read',
      'GET /offers/terms: public, limit 5 per 60 s, protected by only published terms',
      'LIVE socket/offers in edit: no tokens',
      'LIVE socket/offers in watch: scopes offers:read',
      'LIVE socket/offers out changed: scopes none',
      'LIVE socket/offers: signedIn',
      'POST /offers/hook: service, protected by signature',
      'POST /offers/tokens: interactive (no tokens)',
      'POST /offers: admin (admin, manager), guards OwnGuard',
      '',
    ]);
  });
});
