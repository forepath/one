import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';

import { CreateScriptDto } from '../dto/create-script.dto';
import { ScriptResponseDto } from '../dto/script-response.dto';
import { UpdateScriptDto } from '../dto/update-script.dto';
import { ScriptEntity } from '../entities/script.entity';
import { ScriptsRepository } from '../repositories/scripts.repository';
import { AddonChildrenService } from '../services/addon-children.service';
import { PlanOsImageValidationService } from '../services/plan-os-image-validation.service';
import { ScriptService } from '../services/script.service';
import { normalizeOsImagePatterns, sameOsImagePatterns, validateOsImagePatterns } from '../utils/os-image.utils';
import { collectCustomScriptIdsFromPlanDefaults } from '../utils/scripts/plan-provisioning-options.utils';

@Controller('scripts')
@RequireScopes('catalog:admin')
export class ScriptsController {
  constructor(
    private readonly scriptsRepository: ScriptsRepository,
    private readonly scriptService: ScriptService,
    private readonly addonChildren: AddonChildrenService,
    @Optional() private readonly planOsImageValidation?: PlanOsImageValidationService,
  ) {}

  @Get()
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
  ): Promise<ScriptResponseDto[]> {
    const rows = await this.scriptsRepository.findAll(limit ?? 10, offset ?? 0, search);

    return await Promise.all(rows.map((row) => this.mapToResponse(row, false)));
  }

  @Get(':id')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<ScriptResponseDto> {
    const row = await this.scriptsRepository.findByIdOrThrow(id);

    return await this.mapToResponse(row, true);
  }

  @Post()
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async create(@Body() dto: CreateScriptDto): Promise<ScriptResponseDto> {
    const { environmentVariables, envDefaultValues } = this.scriptService.sanitizeEnvironmentVariables(
      dto.environmentVariables?.map((v) => ({
        key: v.key,
        label: v.label,
        description: v.description,
        showInOrderForm: v.showInOrderForm,
        hasDefault: false,
        useRandomDefault: v.useRandomDefault,
        randomDefaultLength: v.randomDefaultLength,
        randomDefaultSpecialChars: v.randomDefaultSpecialChars,
      })),
      dto.defaultValues,
    );
    const provisioningMode = dto.provisioningMode ?? 'simple';

    this.scriptService.validateProvisioningPayload({
      provisioningMode,
      dockerImage: dto.dockerImage,
      containerPort: dto.containerPort,
      hostPort: dto.hostPort,
      workDir: dto.workDir,
      dockerComposeTemplate: dto.dockerComposeTemplate,
      userDataTemplate: dto.userDataTemplate,
      environmentVariables,
    });

    const childLists = await this.addonChildren.validateChildAddonLists(
      null,
      dto.childAddonIds ?? [],
      dto.mandatoryChildAddonIds ?? [],
    );
    const row = await this.scriptsRepository.create({
      key: dto.key.trim(),
      name: dto.name.trim(),
      provisioningMode,
      description: dto.description?.trim() || undefined,
      dockerImage: dto.dockerImage?.trim() || null,
      containerPort: dto.containerPort ?? 8080,
      hostPort: dto.hostPort ?? 80,
      workDir: dto.workDir?.trim() || '/opt/custom-app',
      dockerComposeTemplate: dto.dockerComposeTemplate?.trim() || null,
      userDataTemplate: dto.userDataTemplate?.trim() || null,
      environmentVariables,
      serviceTabs: this.scriptService.sanitizeServiceTabs(dto.serviceTabs),
      envDefaultValues,
      childAddonIds: childLists.childAddonIds,
      mandatoryChildAddonIds: childLists.mandatoryChildAddonIds,
      compatibleOsImages: this.normalizeCompatibleOsImagesInput(dto.compatibleOsImages),
      isActive: dto.isActive ?? true,
    });

    return await this.mapToResponse(row, true);
  }

  @Post(':id')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateScriptDto,
  ): Promise<ScriptResponseDto> {
    const existing = await this.scriptsRepository.findByIdOrThrow(id);
    const updatePayload: Partial<ScriptEntity> = {};

    if (dto.name !== undefined) {
      updatePayload.name = dto.name.trim();
    }

    if (dto.description !== undefined) {
      updatePayload.description = dto.description.trim() || undefined;
    }

    if (dto.provisioningMode !== undefined) {
      updatePayload.provisioningMode = dto.provisioningMode;
    }

    if (dto.dockerImage !== undefined) {
      updatePayload.dockerImage = dto.dockerImage.trim() || null;
    }

    if (dto.containerPort !== undefined) {
      updatePayload.containerPort = dto.containerPort;
    }

    if (dto.hostPort !== undefined) {
      updatePayload.hostPort = dto.hostPort;
    }

    if (dto.workDir !== undefined) {
      updatePayload.workDir = dto.workDir.trim() || '/opt/custom-app';
    }

    if (dto.dockerComposeTemplate !== undefined) {
      updatePayload.dockerComposeTemplate = dto.dockerComposeTemplate?.trim() || null;
    }

    if (dto.userDataTemplate !== undefined) {
      updatePayload.userDataTemplate = dto.userDataTemplate?.trim() || null;
    }

    if (dto.isActive !== undefined) {
      if (dto.isActive === false && existing.isActive) {
        await this.scriptService.assertNotReferencedByActivePlans(id);
      }

      updatePayload.isActive = dto.isActive;
    }

    if (dto.environmentVariables !== undefined || dto.defaultValues !== undefined) {
      const mergedDefaults = dto.defaultValues !== undefined ? dto.defaultValues : (existing.envDefaultValues ?? {});
      const { environmentVariables, envDefaultValues } = this.scriptService.sanitizeEnvironmentVariables(
        (dto.environmentVariables ?? existing.environmentVariables)?.map((v) => ({
          key: v.key,
          label: v.label,
          description: v.description,
          showInOrderForm: v.showInOrderForm,
          hasDefault: false,
          useRandomDefault: v.useRandomDefault,
          randomDefaultLength: v.randomDefaultLength,
          randomDefaultSpecialChars: v.randomDefaultSpecialChars,
        })),
        mergedDefaults,
      );

      updatePayload.environmentVariables = environmentVariables;
      updatePayload.envDefaultValues = envDefaultValues;
    }

    if (dto.serviceTabs !== undefined) {
      updatePayload.serviceTabs = this.scriptService.sanitizeServiceTabs(dto.serviceTabs);
    }

    if (dto.compatibleOsImages !== undefined) {
      const compatibleOsImages = this.normalizeCompatibleOsImagesInput(dto.compatibleOsImages);

      if (!sameOsImagePatterns(compatibleOsImages, existing.compatibleOsImages ?? [])) {
        // Narrowing a script's compatibility must not leave an active plan offering it without a usable OS image.
        await this.planOsImageValidation?.assertActivePlansStillValid(
          (plan) => collectCustomScriptIdsFromPlanDefaults(plan.providerConfigDefaults).includes(existing.id),
          { scripts: new Map([[existing.id, compatibleOsImages]]) },
        );
      }

      updatePayload.compatibleOsImages = compatibleOsImages;
    }

    const mergedForValidation: ScriptEntity = {
      ...existing,
      ...updatePayload,
      environmentVariables: updatePayload.environmentVariables ?? existing.environmentVariables ?? [],
    };

    this.scriptService.validateProvisioningPayload({
      provisioningMode: mergedForValidation.provisioningMode ?? 'simple',
      dockerImage: mergedForValidation.dockerImage,
      containerPort: mergedForValidation.containerPort,
      hostPort: mergedForValidation.hostPort,
      workDir: mergedForValidation.workDir,
      dockerComposeTemplate: mergedForValidation.dockerComposeTemplate,
      userDataTemplate: mergedForValidation.userDataTemplate,
      environmentVariables: mergedForValidation.environmentVariables ?? [],
    });

    if (dto.childAddonIds !== undefined || dto.mandatoryChildAddonIds !== undefined) {
      const childAddonIds = dto.childAddonIds ?? existing.childAddonIds ?? [];
      // An explicit mandatory list must be a subset (validated); stored entries are pruned to the new children.
      const mandatoryChildAddonIds =
        dto.mandatoryChildAddonIds ??
        (existing.mandatoryChildAddonIds ?? []).filter((childId) => childAddonIds.includes(childId));
      const childLists = await this.addonChildren.validateChildAddonLists(null, childAddonIds, mandatoryChildAddonIds);

      updatePayload.childAddonIds = childLists.childAddonIds;
      updatePayload.mandatoryChildAddonIds = childLists.mandatoryChildAddonIds;
    }

    const row = await this.scriptsRepository.update(id, updatePayload);

    return await this.mapToResponse(row, true);
  }

  @Delete(':id')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
    await this.scriptService.assertNotReferencedByActivePlans(id);
    await this.scriptsRepository.delete(id);
  }

  private async mapToResponse(row: ScriptEntity, includeDefaults: boolean): Promise<ScriptResponseDto> {
    return {
      id: row.id,
      key: row.key,
      name: row.name,
      provisioningMode: row.provisioningMode ?? 'simple',
      description: row.description ?? null,
      dockerImage: row.dockerImage ?? null,
      containerPort: row.containerPort,
      hostPort: row.hostPort,
      workDir: row.workDir,
      dockerComposeTemplate: row.dockerComposeTemplate ?? null,
      userDataTemplate: row.userDataTemplate ?? null,
      environmentVariables: row.environmentVariables ?? [],
      serviceTabs: row.serviceTabs ?? [],
      childAddonIds: row.childAddonIds ?? [],
      mandatoryChildAddonIds: row.mandatoryChildAddonIds ?? [],
      compatibleOsImages: row.compatibleOsImages ?? [],
      declaredChildAddons: await this.addonChildren.declaredChildLinksForScript(row),
      ...(includeDefaults && row.envDefaultValues ? { defaultValues: { ...row.envDefaultValues } } : {}),
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private normalizeCompatibleOsImagesInput(values: string[] | undefined): string[] {
    const error = validateOsImagePatterns(values);

    if (error) {
      throw new BadRequestException(error);
    }

    return normalizeOsImagePatterns(values);
  }
}
