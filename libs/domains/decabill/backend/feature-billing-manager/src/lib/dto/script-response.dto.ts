import type {
  ScriptEnvVariableDefinition,
  ScriptServiceTabDefinition,
  ScriptProvisioningMode,
} from '../entities/script.entity';

import type { ChildAddonLinkDto } from './child-addons.dto';

export class ScriptResponseDto {
  id!: string;
  key!: string;
  name!: string;
  provisioningMode!: ScriptProvisioningMode;
  description?: string | null;
  dockerImage?: string | null;
  containerPort!: number;
  hostPort!: number;
  workDir!: string;
  dockerComposeTemplate?: string | null;
  userDataTemplate?: string | null;
  environmentVariables!: ScriptEnvVariableDefinition[];
  /** Declarative service-detail tabs for items provisioned with this template. */
  serviceTabs!: ScriptServiceTabDefinition[];
  /** Addons selected together with this template (admin-managed). */
  childAddonIds!: string[];
  /** Subset of childAddonIds that cannot be deselected while this template is selected. */
  mandatoryChildAddonIds!: string[];
  /** OS images the script works on (ids, globs, comparisons). Empty = every image. */
  compatibleOsImages!: string[];
  /** Children declared by the template's code module (DYNAMIC_SCRIPT_MODULES, read-only). */
  declaredChildAddons!: ChildAddonLinkDto[];
  /** Decrypted default values; only included on admin GET by id. */
  defaultValues?: Record<string, string>;
  isActive!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
}

export class ScriptOrderFieldDto {
  key!: string;
  label!: string;
  description?: string | null;
  required!: boolean;
  /** True when the admin configured a static or server-generated default; value is not exposed to customers. */
  hasDefault!: boolean;
}
