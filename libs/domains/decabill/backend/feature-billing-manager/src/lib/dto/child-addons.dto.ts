import { MAX_CHILD_ADDONS } from '@forepath/decabill/backend/util-contributor-host';
import { ArrayMaxSize, ArrayUnique, IsArray, IsOptional, IsUUID } from 'class-validator';

/** Child addon link as returned to clients. */
export class ChildAddonLinkDto {
  addonId!: string;
  mandatory!: boolean;
  /** Declared by a code module; read-only for admins. */
  declared?: boolean;
  /** Required module of the parent's module: selected with it, never removed with it. */
  dependency?: boolean;
}

/** Admin payload: child addons of an integrated stack. */
export class UpdateChildAddonsDto {
  @IsOptional()
  @IsArray({ message: 'childAddonIds must be an array' })
  @ArrayMaxSize(MAX_CHILD_ADDONS)
  @ArrayUnique()
  @IsUUID('4', { each: true, message: 'Each child addon id must be a UUID' })
  childAddonIds?: string[];

  @IsOptional()
  @IsArray({ message: 'mandatoryChildAddonIds must be an array' })
  @ArrayMaxSize(MAX_CHILD_ADDONS)
  @ArrayUnique()
  @IsUUID('4', { each: true, message: 'Each mandatory child addon id must be a UUID' })
  mandatoryChildAddonIds?: string[];
}

/** Admin view of an integrated stack's child addons. */
export class IntegratedStackChildAddonsResponseDto {
  key!: string;
  displayName!: string;
  /** Loaded from DYNAMIC_INTEGRATED_STACK_MODULES. */
  external!: boolean;
  /** False when an external stack declares its child addons in code. */
  editable!: boolean;
  childAddonIds!: string[];
  mandatoryChildAddonIds!: string[];
  declaredChildAddons!: ChildAddonLinkDto[];
  /** OS images the stack declares compatibility with (code-declared, read-only). Empty = every image. */
  compatibleOsImages!: string[];
}
