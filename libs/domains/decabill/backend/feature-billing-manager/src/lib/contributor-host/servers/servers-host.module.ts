import type { AreaToken } from '@forepath/shared/shared/util-contributor-contract';
import { type ExistingProvider, Global, Module, type Type } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ScriptEntity } from '../../entities/script.entity';
import { ServiceTypeEntity } from '../../entities/service-type.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { ScriptsRepository } from '../../repositories/scripts.repository';
import { ServiceTypesRepository } from '../../repositories/service-types.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SCRIPT_OS_IMAGES, SERVER_KEY_PINS, SERVER_SERVICE_TYPES } from '../../servers/constants/servers.tokens';

import { KeyPinsOfServersService } from './key-pins-of-servers.service';
import { OsImagesOfScriptsService } from './os-images-of-scripts.service';
import { ServiceTypesOfServersService } from './service-types-of-servers.service';

const offer = <T>(token: AreaToken<T>, service: Type<T>): ExistingProvider => ({
  provide: token,
  useExisting: service,
});
const OFFERS = [
  offer(SERVER_KEY_PINS, KeyPinsOfServersService),
  offer(SERVER_SERVICE_TYPES, ServiceTypesOfServersService),
  offer(SCRIPT_OS_IMAGES, OsImagesOfScriptsService),
];

/** What the area servers needs from areas that are still in this library. */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([ScriptEntity, ServiceTypeEntity, SubscriptionItemEntity])],
  providers: [
    KeyPinsOfServersService,
    OsImagesOfScriptsService,
    ScriptsRepository,
    ServiceTypesOfServersService,
    ServiceTypesRepository,
    SubscriptionItemsRepository,
    ...OFFERS,
  ],
  exports: OFFERS.map(({ provide }) => provide),
})
export class ServersHostModule {}
