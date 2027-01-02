import {
  ControllerSettingsOverrideEntity,
  ControllerSettingsOverridesRepository,
} from '@forepath/agenstra/backend/feature-agent-controller';
import { UserEntity, UsersRepository } from '@forepath/identity/backend';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

/** What the page of the installed packages needs from the agent controller. */
@Module({
  imports: [TypeOrmModule.forFeature([ControllerSettingsOverrideEntity, UserEntity])],
  providers: [ControllerSettingsOverridesRepository, UsersRepository],
  exports: [ControllerSettingsOverridesRepository, UsersRepository],
})
export class ControllerPackagesModule {}
