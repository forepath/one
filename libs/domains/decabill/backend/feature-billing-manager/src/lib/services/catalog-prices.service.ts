import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { DEFAULT_CURRENCY, isKnownCurrency, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import {
  CATALOG_PRICE_OWN_BASE_TARGET_TYPES,
  CatalogPriceTargetType,
  catalogPriceDecimals,
  isCatalogPriceTargetType,
  roundToDecimals,
} from '../constants/catalog-price.constants';
import { CatalogPriceEntity } from '../entities/catalog-price.entity';
import { CatalogPricesRepository } from '../repositories/catalog-prices.repository';

/** Largest amount `numeric(14,4)` can hold (10 integer digits). */
const MAX_AMOUNT = 9_999_999_999;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One explicit price as the admin APIs return it. */
export interface CatalogPriceView {
  currency: string;
  amount: number;
}

/**
 * Administration of explicit per-currency catalog prices (current tenant). Validates the target (exists, belongs to
 * the tenant), the currency (known ISO 4217 code, not EUR: EUR is the price on the item itself) and the amount
 * (≥ 0, at most the currency's decimal places; see `catalogPriceDecimals`).
 */
@Injectable()
export class CatalogPricesService {
  constructor(
    private readonly repository: CatalogPricesRepository,
    private readonly dataSource: DataSource,
  ) {}

  /** Explicit prices of an item, sorted by currency. */
  async list(targetType: CatalogPriceTargetType, targetId: string): Promise<CatalogPriceView[]> {
    await this.assertTarget(targetType, targetId);

    return (await this.repository.findForTarget(targetType, targetId)).map(toView);
  }

  /** Explicit prices of many items of one type, by target id (no tenant check: read helper for list responses). */
  async listForTargets(
    targetType: CatalogPriceTargetType,
    targetIds: string[],
  ): Promise<Map<string, CatalogPriceView[]>> {
    const out = new Map<string, CatalogPriceView[]>();

    for (const row of await this.repository.findForTargets(targetType, targetIds)) {
      out.set(row.targetId, [...(out.get(row.targetId) ?? []), toView(row)]);
    }

    return out;
  }

  /** Sets (inserts or updates) the price of an item in one currency. */
  async set(
    targetType: CatalogPriceTargetType,
    targetId: string,
    currency: string,
    amount: number,
    manager?: EntityManager,
  ): Promise<CatalogPriceView> {
    const tenantId = await this.assertTarget(targetType, targetId, manager);
    // Managed base-currency prices of plans (non-EUR base) are written here too: only EUR stays reserved.
    const price = this.validatePrice(targetType, currency, amount);

    return toView(await this.repository.upsert(tenantId, targetType, targetId, price.currency, price.amount, manager));
  }

  /**
   * Replaces all explicit prices of an item with `prices` (currencies not listed are removed). Runs in one
   * transaction (or the given manager's).
   */
  async replaceAll(
    targetType: CatalogPriceTargetType,
    targetId: string,
    prices: Array<{ currency: string; amount: number }>,
    manager?: EntityManager,
    baseCurrency: string = DEFAULT_CURRENCY,
  ): Promise<CatalogPriceView[]> {
    const validated = prices.map((p) => this.validatePrice(targetType, p.currency, p.amount, baseCurrency));
    const seen = new Set<string>();

    for (const p of validated) {
      if (seen.has(p.currency)) {
        throw new BadRequestException(`Currency ${p.currency} is listed more than once`);
      }

      seen.add(p.currency);
    }

    const run = async (em: EntityManager) => {
      const tenantId = await this.assertTarget(targetType, targetId, em);

      for (const existing of await this.repository.findForTarget(targetType, targetId, em)) {
        if (!seen.has(existing.currency)) {
          await this.repository.deleteOne(targetType, targetId, existing.currency, em);
        }
      }

      for (const p of validated) {
        await this.repository.upsert(tenantId, targetType, targetId, p.currency, p.amount, em);
      }

      return (await this.repository.findForTarget(targetType, targetId, em)).map(toView);
    };

    return manager ? await run(manager) : await this.dataSource.transaction(run);
  }

  /** Removes the price of an item in one currency (it is derived from EUR again); 404 when there is none. */
  async delete(
    targetType: CatalogPriceTargetType,
    targetId: string,
    currency: string,
    manager?: EntityManager,
  ): Promise<void> {
    await this.assertTarget(targetType, targetId, manager);

    const code = normalizeCurrency(currency, '');

    if (!(await this.repository.deleteOne(targetType, targetId, code, manager))) {
      throw new NotFoundException(`No explicit ${code || 'currency'} price for this item`);
    }
  }

  /** Removes all explicit prices of an item (call when the item is deleted). */
  async deleteForTarget(targetType: CatalogPriceTargetType, targetId: string, manager?: EntityManager): Promise<void> {
    await this.repository.deleteForTarget(targetType, targetId, manager);
  }

  /**
   * Validates one explicit price: known currency other than EUR, finite amount ≥ 0 within `numeric(14,4)` and with
   * at most the currency's decimal places for the target type. Returns the normalized currency.
   *
   * @throws BadRequestException
   */
  validatePrice(
    targetType: CatalogPriceTargetType,
    currency: string,
    amount: number,
    /** Currency of the item's own price (EUR for most items; an article's or a plan's base currency). */
    baseCurrency: string = DEFAULT_CURRENCY,
  ): { currency: string; amount: number } {
    if (!isCatalogPriceTargetType(targetType)) {
      throw new BadRequestException(`Unknown price target type ${String(targetType)}`);
    }

    const code = normalizeCurrency(currency, '');

    if (!isKnownCurrency(code)) {
      throw new BadRequestException(`Unknown currency ${code || '(empty)'}`);
    }

    if (code === normalizeCurrency(baseCurrency)) {
      throw new BadRequestException(`The ${code} price is set on the item itself, not as a currency price`);
    }

    // EUR is the canonical price of every other item (derived from a non-EUR base currency): only articles and
    // shipping rates store an explicit EUR price row (the database enforces the same rule).
    if (code === DEFAULT_CURRENCY && !CATALOG_PRICE_OWN_BASE_TARGET_TYPES.has(targetType)) {
      throw new BadRequestException('The EUR price is derived from the base currency, not set as a currency price');
    }

    const value = typeof amount === 'string' ? Number(amount) : amount;

    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_AMOUNT) {
      throw new BadRequestException('Amount must be a number of at least 0');
    }

    const decimals = catalogPriceDecimals(targetType, code);

    if (Math.abs(roundToDecimals(value, decimals) - value) > 1e-9) {
      throw new BadRequestException(`Amounts in ${code} have at most ${decimals} decimal places here`);
    }

    return { currency: code, amount: roundToDecimals(value, decimals) };
  }

  /** Throws 404 unless the target exists in the current tenant; returns the tenant id. */
  private async assertTarget(
    targetType: CatalogPriceTargetType,
    targetId: string,
    manager?: EntityManager,
  ): Promise<string> {
    if (!isCatalogPriceTargetType(targetType)) {
      throw new BadRequestException(`Unknown price target type ${String(targetType)}`);
    }

    const tenantId = getRequiredTenantId();

    if (
      typeof targetId !== 'string' ||
      !UUID_PATTERN.test(targetId) ||
      !(await this.repository.targetBelongsToTenant(targetType, targetId, tenantId, manager))
    ) {
      throw new NotFoundException(`${targetType} ${targetId} not found`);
    }

    return tenantId;
  }
}

function toView(row: CatalogPriceEntity): CatalogPriceView {
  return { currency: row.currency, amount: Number(row.amount) };
}
