import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';

import { CatalogPriceTargetType } from '../constants/catalog-price.constants';
import { MeterResponseDto } from '../dto/meter-response.dto';
import { CreateMeterDto, UpdateMeterDto } from '../dto/meter.dto';
import type { MeterEntity } from '../entities/meter.entity';
import { MetersRepository } from '../repositories/meters.repository';
import { CatalogPriceViewsService } from '../services/catalog-price-views.service';
import { MeterService } from '../services/meter.service';

@Controller('meters')
@RequireScopes('catalog:admin')
export class MetersController {
  constructor(
    private readonly metersRepository: MetersRepository,
    private readonly meterService: MeterService,
    private readonly catalogPriceViews: CatalogPriceViewsService,
  ) {}

  @Get()
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @RequireScopes('catalog:admin')
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
  ): Promise<MeterResponseDto[]> {
    const rows = await this.metersRepository.findAll(limit ?? 10, offset ?? 0, search);

    return await this.mapWithPrices(rows);
  }

  @Get(':id')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @RequireScopes('catalog:admin')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<MeterResponseDto> {
    const row = await this.metersRepository.findByIdOrThrow(id);

    return await this.mapOne(row);
  }

  @Post()
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async create(@Body() dto: CreateMeterDto): Promise<MeterResponseDto> {
    this.catalogPriceViews.validateInput(CatalogPriceTargetType.METER, dto.prices);

    const row = await this.meterService.createMeter(dto);

    await this.catalogPriceViews.save(CatalogPriceTargetType.METER, row.id, dto.prices);

    return await this.mapOne(row);
  }

  @Post(':id')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateMeterDto,
  ): Promise<MeterResponseDto> {
    this.catalogPriceViews.validateInput(CatalogPriceTargetType.METER, dto.prices);

    const row = await this.meterService.updateMeter(id, dto);

    await this.catalogPriceViews.save(CatalogPriceTargetType.METER, row.id, dto.prices);

    return await this.mapOne(row);
  }

  @Delete(':id')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
    await this.meterService.deleteMeter(id);
  }

  private async mapOne(row: MeterEntity): Promise<MeterResponseDto> {
    const [response] = await this.mapWithPrices([row]);

    return response as MeterResponseDto;
  }

  /** Adds the explicit currency prices and the effective price per relevant currency of the default unit price. */
  private async mapWithPrices(rows: MeterEntity[]): Promise<MeterResponseDto[]> {
    const views = await this.catalogPriceViews.forTargets(
      CatalogPriceTargetType.METER,
      rows.map((row) => ({ targetId: row.id, eurAmount: Number(row.defaultUnitPriceNet) })),
    );

    return rows.map((row) => ({
      ...this.meterService.mapMeterToResponse(row),
      prices: views.get(row.id)?.prices ?? [],
      currencyPrices: views.get(row.id)?.currencyPrices ?? [],
    }));
  }
}
