import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

import type { CloudInitProvisioningMode } from '../entities/cloud-init-config.entity';
import { MAX_CHILD_ADDONS } from '../utils/addon-children.utils';

import {
  CloudInitConfigEnvVariableDefinitionDto,
  CloudInitConfigServiceTabDefinitionDto,
} from './create-cloud-init-config.dto';

const PROVISIONING_MODES: CloudInitProvisioningMode[] = ['simple', 'compose-template', 'user-data-template'];

export class UpdateCloudInitConfigDto {
  @IsOptional()
  @IsString({ message: 'Name must be a string' })
  name?: string;

  @IsOptional()
  @IsString({ message: 'Description must be a string' })
  description?: string;

  @IsOptional()
  @IsIn(PROVISIONING_MODES, { message: 'Invalid provisioning mode' })
  provisioningMode?: CloudInitProvisioningMode;

  @IsOptional()
  @IsString({ message: 'Docker image must be a string' })
  dockerImage?: string;

  @IsOptional()
  @IsInt({ message: 'Container port must be an integer' })
  @Min(1)
  @Max(65535)
  containerPort?: number;

  @IsOptional()
  @IsInt({ message: 'Host port must be an integer' })
  @Min(1)
  @Max(65535)
  hostPort?: number;

  @IsOptional()
  @IsString({ message: 'Work directory must be a string' })
  workDir?: string;

  @IsOptional()
  @IsString({ message: 'Docker compose template must be a string' })
  dockerComposeTemplate?: string | null;

  @IsOptional()
  @IsString({ message: 'User data template must be a string' })
  userDataTemplate?: string | null;

  @IsOptional()
  @IsArray({ message: 'Environment variables must be an array' })
  @ValidateNested({ each: true })
  @Type(() => CloudInitConfigEnvVariableDefinitionDto)
  environmentVariables?: CloudInitConfigEnvVariableDefinitionDto[];

  @IsOptional()
  @IsArray({ message: 'Service tabs must be an array' })
  @ValidateNested({ each: true })
  @Type(() => CloudInitConfigServiceTabDefinitionDto)
  serviceTabs?: CloudInitConfigServiceTabDefinitionDto[];

  @IsOptional()
  @IsObject({ message: 'Default values must be an object' })
  defaultValues?: Record<string, string>;

  /** Addons selected together with this one (UUIDs of active catalog addons). */
  @IsOptional()
  @IsArray({ message: 'childAddonIds must be an array' })
  @ArrayMaxSize(MAX_CHILD_ADDONS)
  @ArrayUnique()
  @IsUUID('4', { each: true, message: 'Each child addon id must be a UUID' })
  childAddonIds?: string[];

  /** Subset of childAddonIds that cannot be deselected while this one is selected. */
  @IsOptional()
  @IsArray({ message: 'mandatoryChildAddonIds must be an array' })
  @ArrayMaxSize(MAX_CHILD_ADDONS)
  @ArrayUnique()
  @IsUUID('4', { each: true, message: 'Each mandatory child addon id must be a UUID' })
  mandatoryChildAddonIds?: string[];

  @IsOptional()
  @IsBoolean({ message: 'isActive must be a boolean' })
  isActive?: boolean;
}
