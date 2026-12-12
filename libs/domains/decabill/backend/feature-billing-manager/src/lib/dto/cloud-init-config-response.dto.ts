import type {
  CloudInitConfigEnvVariableDefinition,
  CloudInitConfigServiceTabDefinition,
  CloudInitProvisioningMode,
} from '../entities/cloud-init-config.entity';

import type { ChildAddonLinkDto } from './child-addons.dto';

export class CloudInitConfigResponseDto {
  id!: string;
  key!: string;
  name!: string;
  provisioningMode!: CloudInitProvisioningMode;
  description?: string | null;
  dockerImage?: string | null;
  containerPort!: number;
  hostPort!: number;
  workDir!: string;
  dockerComposeTemplate?: string | null;
  userDataTemplate?: string | null;
  environmentVariables!: CloudInitConfigEnvVariableDefinition[];
  /** Declarative service-detail tabs for items provisioned with this template. */
  serviceTabs!: CloudInitConfigServiceTabDefinition[];
  /** Addons selected together with this template (admin-managed). */
  childAddonIds!: string[];
  /** Subset of childAddonIds that cannot be deselected while this template is selected. */
  mandatoryChildAddonIds!: string[];
  /** Children declared by the template's code module (DYNAMIC_CLOUD_INIT_MODULES, read-only). */
  declaredChildAddons!: ChildAddonLinkDto[];
  /** Decrypted default values; only included on admin GET by id. */
  defaultValues?: Record<string, string>;
  isActive!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
}

export class CloudInitConfigOrderFieldDto {
  key!: string;
  label!: string;
  description?: string | null;
  required!: boolean;
  /** True when the admin configured a static or server-generated default; value is not exposed to customers. */
  hasDefault!: boolean;
}
