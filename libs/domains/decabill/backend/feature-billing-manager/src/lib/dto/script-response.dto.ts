import type { ScriptEnvVariableDefinition } from '@forepath/decabill/backend/util-contributor-host';

import type { ScriptServiceTabDefinition, ScriptProvisioningMode } from '../entities/script.entity';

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
  /**
   * Integrated script of an integrated stack (provisioning mode `module`): always active, not deletable; provisioning,
   * compatibility and declared children come from the stack, name, description and child addons stay editable.
   */
  integrated!: boolean;
  /** Key of the integrated stack (plans offer it as `integrated:<moduleKey>`); null for admin scripts. */
  moduleKey!: string | null;
  /** Display name the integrated stack declares (integrated scripts only). */
  moduleDisplayName?: string | null;
  /** Integrated stack loaded from DYNAMIC_INTEGRATED_STACK_MODULES (integrated scripts only). */
  external?: boolean;
  /** False when the integrated stack is no longer registered or cannot provision (integrated scripts only). */
  moduleAvailable?: boolean;
  /** False when an external stack declares its child addons in code (read-only). */
  childAddonsEditable!: boolean;
  /** Product config fields the integrated stack reads (plan editor and order form; integrated scripts only). */
  productConfigFields?: string[];
  /** Supported values of the authenticationMethod product field (integrated scripts only). */
  authenticationMethods?: string[];
  /** Features of the integrated stack shown on the service page (integrated scripts only). */
  capabilities?: { consoleLink: boolean };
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
  /** Fixed choices of the field. */
  options?: Array<{ value: string; label: string }>;
  /** Preselected choice; only set together with `options`. */
  defaultValue?: string;
}
