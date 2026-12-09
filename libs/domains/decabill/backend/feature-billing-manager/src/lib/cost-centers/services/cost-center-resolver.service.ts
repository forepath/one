import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { SHIPPING_LINE_KIND } from '../../shipping/constants/shipping.constants';
import { CostCenterAssignmentTarget, CostCenterOrigin } from '../constants/cost-center.constants';

export interface ResolvedCostCenter {
  costCenterId: string | null;
  number: string | null;
  origin: CostCenterOrigin;
}

interface CenterRef {
  id: string;
  number: string;
}

export interface InvoiceLineRef {
  id: string;
  costCenterId?: string | null;
  addonId?: string | null;
  servicePlanId?: string | null;
  inventoryArticleId?: string | null;
  /** `shipping`: without an own article it takes the article of the invoice's largest goods line. */
  lineKind?: string | null;
  lineNet?: string | number | null;
}

export interface SupplierLineRef {
  id: string;
  costCenterId?: string | null;
  inventoryArticleId?: string | null;
  vehicleId?: string | null;
}

const UNASSIGNED: ResolvedCostCenter = { costCenterId: null, number: null, origin: CostCenterOrigin.UNASSIGNED };

/**
 * Defaults chain of the cost accounting: explicit line value → project → addon → service plan → vehicle (supplier
 * lines, fuel entries) → inventory article → supplier → tenant default → unassigned. Default assignments only count while their cost center is active and valid
 * on the booking date; an explicit line value always wins (it was chosen deliberately). Used by the cost center
 * ledger and by the accounting postings (journal line `cost_center`, DATEV KOST1), so both agree.
 */
@Injectable()
export class CostCenterResolverService {
  constructor(@Optional() private readonly dataSource?: DataSource) {}

  /** Explicit cost centers on document lines must exist in the document's tenant. */
  async assertInTenant(
    tenantId: string,
    ids: Array<string | null | undefined>,
    manager: EntityManager | undefined = this.dataSource?.manager,
  ): Promise<void> {
    const unique = [...new Set(ids.filter((id): id is string => !!id))];

    if (unique.length === 0 || !manager) {
      return;
    }

    const found: Array<{ id: string }> = await manager.query(
      `SELECT id FROM billing_cost_centers WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
      [tenantId, unique],
    );

    if (found.length !== unique.length) {
      throw new BadRequestException('Unknown cost center');
    }
  }

  /** Explicit cost center of a line: must belong to the document's tenant (else ignored). */
  async byId(manager: EntityManager, tenantId: string, id: string | null | undefined): Promise<CenterRef | null> {
    if (!id) {
      return null;
    }

    const rows: CenterRef[] = await manager.query(
      `SELECT id, number FROM billing_cost_centers WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId],
    );

    return rows[0] ?? null;
  }

  async byNumber(
    manager: EntityManager,
    tenantId: string,
    number: string | null | undefined,
  ): Promise<CenterRef | null> {
    const value = number?.trim();

    if (!value) {
      return null;
    }

    const rows: CenterRef[] = await manager.query(
      `SELECT id, number FROM billing_cost_centers WHERE tenant_id = $1 AND number = $2`,
      [tenantId, value],
    );

    return rows[0] ?? null;
  }

  async tenantDefault(manager: EntityManager, tenantId: string, date: string): Promise<CenterRef | null> {
    const rows: CenterRef[] = await manager.query(
      `SELECT id, number FROM billing_cost_centers
       WHERE tenant_id = $1 AND is_default AND active ${VALID_ON('$2')}
       LIMIT 1`,
      [tenantId, date],
    );

    return rows[0] ?? null;
  }

  async assignment(
    manager: EntityManager,
    tenantId: string,
    targetType: CostCenterAssignmentTarget,
    targetId: string | null | undefined,
    date: string,
  ): Promise<CenterRef | null> {
    if (!targetId) {
      return null;
    }

    const rows: CenterRef[] = await manager.query(
      `SELECT c.id, c.number FROM billing_cost_center_assignments a
       JOIN billing_cost_centers c ON c.id = a.cost_center_id
       WHERE a.target_type = $1 AND a.target_id = $2 AND a.tenant_id = $3 AND c.tenant_id = $3 AND c.active
         ${VALID_ON('$4', 'c')}`,
      [targetType, targetId, tenantId, date],
    );

    return rows[0] ?? null;
  }

  /** Cost centers of invoice lines (keyed by line id). */
  async resolveInvoiceLines(
    manager: EntityManager,
    tenantId: string,
    invoice: { projectId?: string | null; subscriptionId?: string | null },
    lines: InvoiceLineRef[],
    date: string,
  ): Promise<Map<string, ResolvedCostCenter>> {
    const cache = new Map<string, CenterRef | null>();
    const cached = async (key: string, load: () => Promise<CenterRef | null>) => {
      if (!cache.has(key)) {
        cache.set(key, await load());
      }

      return cache.get(key) ?? null;
    };
    const planId = invoice.subscriptionId
      ? await cached(`sub:${invoice.subscriptionId}`, async () => {
          const rows: Array<{ plan_id: string }> = await manager.query(
            `SELECT plan_id FROM billing_subscriptions WHERE id = $1`,
            [invoice.subscriptionId],
          );

          return rows[0] ? { id: rows[0].plan_id, number: '' } : null;
        })
      : null;
    const result = new Map<string, ResolvedCostCenter>();
    // Shipping follows the goods: the article of the largest goods line of the invoice (article orders).
    const goodsArticleId =
      [...lines]
        .filter((line) => line.inventoryArticleId)
        .sort((a, b) => Number(b.lineNet ?? 0) - Number(a.lineNet ?? 0))[0]?.inventoryArticleId ?? null;

    for (const line of lines) {
      const articleId = line.inventoryArticleId ?? (line.lineKind === SHIPPING_LINE_KIND ? goodsArticleId : null);
      const steps: Array<[CostCenterOrigin, () => Promise<CenterRef | null>]> = [
        [
          CostCenterOrigin.LINE,
          () => cached(`id:${line.costCenterId}`, () => this.byId(manager, tenantId, line.costCenterId)),
        ],
        [
          CostCenterOrigin.PROJECT,
          () =>
            cached(`project:${invoice.projectId}`, () =>
              this.assignment(manager, tenantId, CostCenterAssignmentTarget.PROJECT, invoice.projectId, date),
            ),
        ],
        [
          CostCenterOrigin.ADDON,
          () =>
            cached(`addon:${line.addonId}`, () =>
              this.assignment(manager, tenantId, CostCenterAssignmentTarget.ADDON, line.addonId, date),
            ),
        ],
        [
          CostCenterOrigin.SERVICE_PLAN,
          () =>
            cached(`plan:${line.servicePlanId ?? planId?.id}`, () =>
              this.assignment(
                manager,
                tenantId,
                CostCenterAssignmentTarget.SERVICE_PLAN,
                line.servicePlanId ?? planId?.id,
                date,
              ),
            ),
        ],
        [
          CostCenterOrigin.INVENTORY_ARTICLE,
          () =>
            cached(`article:${articleId}`, () =>
              this.assignment(manager, tenantId, CostCenterAssignmentTarget.INVENTORY_ARTICLE, articleId, date),
            ),
        ],
        [CostCenterOrigin.TENANT_DEFAULT, () => cached('default', () => this.tenantDefault(manager, tenantId, date))],
      ];

      result.set(line.id, await firstMatch(steps));
    }

    return result;
  }

  /** Cost centers of supplier invoice lines (keyed by line id). */
  async resolveSupplierLines(
    manager: EntityManager,
    tenantId: string,
    supplierId: string,
    lines: SupplierLineRef[],
    date: string,
  ): Promise<Map<string, ResolvedCostCenter>> {
    const supplier = await this.assignment(manager, tenantId, CostCenterAssignmentTarget.SUPPLIER, supplierId, date);
    const fallback = await this.tenantDefault(manager, tenantId, date);
    const result = new Map<string, ResolvedCostCenter>();

    for (const line of lines) {
      result.set(
        line.id,
        await firstMatch([
          [CostCenterOrigin.LINE, () => this.byId(manager, tenantId, line.costCenterId)],
          [
            CostCenterOrigin.VEHICLE,
            () => this.assignment(manager, tenantId, CostCenterAssignmentTarget.VEHICLE, line.vehicleId, date),
          ],
          [
            CostCenterOrigin.INVENTORY_ARTICLE,
            () =>
              this.assignment(
                manager,
                tenantId,
                CostCenterAssignmentTarget.INVENTORY_ARTICLE,
                line.inventoryArticleId,
                date,
              ),
          ],
          [CostCenterOrigin.SUPPLIER, async () => supplier],
          [CostCenterOrigin.TENANT_DEFAULT, async () => fallback],
        ]),
      );
    }

    return result;
  }

  /** Stock movements (cost of goods): article default → tenant default. */
  async resolveArticle(
    manager: EntityManager,
    tenantId: string,
    articleId: string | null | undefined,
    date: string,
  ): Promise<ResolvedCostCenter> {
    return await firstMatch([
      [
        CostCenterOrigin.INVENTORY_ARTICLE,
        () => this.assignment(manager, tenantId, CostCenterAssignmentTarget.INVENTORY_ARTICLE, articleId, date),
      ],
      [CostCenterOrigin.TENANT_DEFAULT, () => this.tenantDefault(manager, tenantId, date)],
    ]);
  }

  /** Vehicle fuel / charging entries: explicit cost center → vehicle default → tenant default. */
  async resolveVehicle(
    manager: EntityManager,
    tenantId: string,
    costCenterId: string | null | undefined,
    vehicleId: string | null | undefined,
    date: string,
  ): Promise<ResolvedCostCenter> {
    return await firstMatch([
      [CostCenterOrigin.LINE, () => this.byId(manager, tenantId, costCenterId)],
      [
        CostCenterOrigin.VEHICLE,
        () => this.assignment(manager, tenantId, CostCenterAssignmentTarget.VEHICLE, vehicleId, date),
      ],
      [CostCenterOrigin.TENANT_DEFAULT, () => this.tenantDefault(manager, tenantId, date)],
    ]);
  }

  /**
   * Carrier cost of a shipment: explicit cost center → plan of its first subscription goods → article of its first
   * goods → tenant default (the costs follow the goods they deliver).
   */
  async resolveShipment(
    manager: EntityManager,
    tenantId: string,
    costCenterId: string | null | undefined,
    goods: { planId?: string | null; articleId?: string | null },
    date: string,
  ): Promise<ResolvedCostCenter> {
    return await firstMatch([
      [CostCenterOrigin.LINE, () => this.byId(manager, tenantId, costCenterId)],
      [
        CostCenterOrigin.SERVICE_PLAN,
        () => this.assignment(manager, tenantId, CostCenterAssignmentTarget.SERVICE_PLAN, goods.planId, date),
      ],
      [
        CostCenterOrigin.INVENTORY_ARTICLE,
        () => this.assignment(manager, tenantId, CostCenterAssignmentTarget.INVENTORY_ARTICLE, goods.articleId, date),
      ],
      [CostCenterOrigin.TENANT_DEFAULT, () => this.tenantDefault(manager, tenantId, date)],
    ]);
  }

  /** Accounting journal line: its cost center number → tenant default. */
  async resolveJournalLine(
    manager: EntityManager,
    tenantId: string,
    number: string | null | undefined,
    date: string,
  ): Promise<ResolvedCostCenter> {
    return await firstMatch([
      [CostCenterOrigin.JOURNAL, () => this.byNumber(manager, tenantId, number)],
      [CostCenterOrigin.TENANT_DEFAULT, () => this.tenantDefault(manager, tenantId, date)],
    ]);
  }
}

/** SQL condition: cost center valid on the given date parameter. */
function VALID_ON(param: string, alias?: string): string {
  const p = alias ? `${alias}.` : '';

  return `AND (${p}valid_from IS NULL OR ${p}valid_from <= ${param}::date) AND (${p}valid_to IS NULL OR ${p}valid_to >= ${param}::date)`;
}

async function firstMatch(
  steps: Array<[CostCenterOrigin, () => Promise<CenterRef | null>]>,
): Promise<ResolvedCostCenter> {
  for (const [origin, load] of steps) {
    const center = await load();

    if (center) {
      return { costCenterId: center.id, number: center.number, origin };
    }
  }

  return UNASSIGNED;
}
