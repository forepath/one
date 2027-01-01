import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';

import { FxRateDto } from '../accounting/dto/accounting.dto';
import { AccountingFxService } from '../accounting/services/accounting-fx.service';
import { ExchangeRatesQueryDto } from '../dto/exchange-rates.dto';
import { BillingAuditLogService } from '../services/billing-audit-log.service';
import { ExchangeRatesService } from '../services/exchange-rates.service';

/**
 * Exchange rates without accounting: the currency status of the request tenant and the installation-wide rate table
 * (ECB reference rates and manual rates). Changing rates needs a TENANTS_ALLOW_GLOBAL_VIEWS tenant, unless only one
 * tenant is configured. Reading needs `billing:admin`; changing rates needs `exchange_rates:admin` (they apply to every
 * tenant).
 */
@Controller('admin/billing/exchange-rates')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('billing:admin')
export class AdminExchangeRatesController {
  constructor(
    private readonly exchangeRates: ExchangeRatesService,
    private readonly fx: AccountingFxService,
    private readonly auditLog: BillingAuditLogService,
  ) {}

  @Get('overview')
  async overview() {
    return await this.exchangeRates.overview();
  }

  @Get()
  async list(@Query() query: ExchangeRatesQueryDto) {
    return await this.fx.listRates({
      currency: query.currency,
      from: query.from,
      to: query.to,
      search: query.search,
      searchCodes: query.searchCodes,
      limit: Math.min(query.limit ?? 50, 500),
      offset: query.offset ?? 0,
    });
  }

  @Post()
  @RequireScopes('exchange_rates:admin')
  async setRate(@Body() dto: FxRateDto, @Req() req: RequestWithUser) {
    this.exchangeRates.assertCanEdit();

    const userId = getUserFromRequest(req).userId ?? null;
    const rate = await this.fx.setManualRate(dto.currency, dto.rateDate, dto.rate, userId);

    await this.auditLog.log({
      process: 'exchange_rate.set',
      level: 'info',
      message: `Manual rate ${dto.currency} ${dto.rateDate}`,
      userId: userId ?? undefined,
      context: { ...dto },
    });

    return rate;
  }

  @Post('fetch')
  @RequireScopes('exchange_rates:admin')
  async fetchRates() {
    this.exchangeRates.assertCanEdit();

    return { stored: await this.fx.fetchEcbRates() };
  }
}
