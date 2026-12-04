import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { SettlementDocumentType } from '../../constants/settlement.constants';
import { DocumentSettlementEntity } from '../../entities/document-settlement.entity';
import type { InvoiceEntity } from '../../entities/invoice.entity';
import { roundMoney } from '../../utils/settlement-state.util';
import { DunningStatus } from '../constants/dunning.constants';
import { DunningCaseEntity } from '../entities/dunning-case.entity';

import { DunningChargesService } from './dunning-charges.service';
import { todayIso } from './dunning-today.util';

/**
 * Amount due of an invoice including open dunning charges (online payment, bank matching, customer views). Light on
 * dependencies so payment code can use it without pulling in the dunning engine.
 */
@Injectable()
export class DunningAmountDueService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly charges: DunningChargesService,
  ) {}

  /** Open charges of the invoice's case (0 without an open case or after a waiver). */
  async openCharges(invoice: Pick<InvoiceEntity, 'id' | 'totalGross'>): Promise<number> {
    const dunningCase = await this.dataSource
      .getRepository(DunningCaseEntity)
      .findOne({ where: { invoiceId: invoice.id } });

    if (!dunningCase || dunningCase.status === DunningStatus.CLOSED) {
      return 0;
    }

    const settlements = await this.dataSource.getRepository(DocumentSettlementEntity).find({
      where: { documentType: SettlementDocumentType.INVOICE, documentId: invoice.id },
    });

    return this.charges.compute(dunningCase, invoice, settlements, todayIso()).open;
  }

  async amountDue(invoice: Pick<InvoiceEntity, 'id' | 'totalGross' | 'balanceDue'>): Promise<number> {
    const balance = Number(invoice.balanceDue);

    if (balance <= 0) {
      return balance;
    }

    return roundMoney(balance + (await this.openCharges(invoice)));
  }
}
