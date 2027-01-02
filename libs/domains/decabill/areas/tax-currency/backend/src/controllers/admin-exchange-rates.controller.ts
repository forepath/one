import {
  EXCHANGE_RATES_ADMIN_SCOPE,
  type ExchangeRate,
  type ExchangeRatePage,
  type ExchangeRatesOverview,
} from '@decabill/tax-currency-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { AUDIT_LOG, type AuditLogApi } from '@forepath/decabill/backend/util-contributor-host';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Unprotected } from '@forepath/shared/backend/util-versions';
import { Body, Controller, Get, Inject, Post, Query, Req } from '@nestjs/common';

import { ExchangeRatesQueryDto, SetExchangeRateDto } from '../dto/exchange-rates.dto';
import { ExchangeRateOverviewService } from '../services/exchange-rate-overview.service';
import { ExchangeRatesService } from '../services/exchange-rates.service';

/**
 * Exchange rates without accounting: the currencies of the tenant and the rates of the whole installation. Changing
 * them has its own scope, because they apply to every tenant.
 */
@Controller('admin/billing/exchange-rates')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('billing:admin')
export class AdminExchangeRatesController {
  constructor(
    private readonly overviews: ExchangeRateOverviewService,
    private readonly rates: ExchangeRatesService,
    @Inject(AUDIT_LOG) private readonly auditLog: AuditLogApi,
  ) {}

  @Get('overview')
  async overview(): Promise<ExchangeRatesOverview> {
    return await this.overviews.overview();
  }

  @Get()
  async list(@Query() query: ExchangeRatesQueryDto): Promise<ExchangeRatePage> {
    return await this.rates.listRates({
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
  @RequireScopes(EXCHANGE_RATES_ADMIN_SCOPE)
  @Unprotected('The form always sends the whole rate of one day, there is nothing to merge')
  async setRate(@Body() dto: SetExchangeRateDto, @Req() req: RequestWithUser): Promise<ExchangeRate> {
    this.overviews.assertCanEdit();

    const userId = getUserFromRequest(req).userId ?? null;
    const rate = await this.rates.setManualRate(dto.currency, dto.rateDate, dto.rate, userId);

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
  @RequireScopes(EXCHANGE_RATES_ADMIN_SCOPE)
  @Unprotected('Fetches rates, not an edit of an entry')
  async fetchRates(): Promise<{ stored: number }> {
    this.overviews.assertCanEdit();

    return { stored: await this.rates.fetchEcbRates() };
  }
}
