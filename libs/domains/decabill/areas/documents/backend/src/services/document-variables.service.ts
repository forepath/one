import {
  addressLineOf,
  type DocumentLinkType,
  DocumentPartyKind,
  DocumentPartyStatus,
  type DocumentVariable,
  toDocumentText,
} from '@decabill/documents-api';
import {
  ISSUER_PROFILES,
  OUTPUT_LANGUAGE,
  type IssuerProfilesApi,
  type OutputLanguageApi,
} from '@decabill/platform-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { normalizeOutputLanguage, outputFormatter, type OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';

import type { DocumentLinkEntity } from '../entities/document-link.entity';
import type { DocumentEntity } from '../entities/document.entity';
import { DocumentLinksRepository } from '../repositories/document-links.repository';
import { DocumentPartiesRepository } from '../repositories/document-parties.repository';
import type { DocumentVariableContext } from '../types/document-variables.types';

import { DocumentRecordsService } from './document-records.service';

/** Only the first linked record of a kind counts. */
const firstTargets = (links: readonly DocumentLinkEntity[]): Partial<Record<DocumentLinkType, string>> =>
  Object.fromEntries([...links].reverse().map(({ linkType, targetId }) => [linkType, targetId]));

/**
 * Resolves the values of the variables a document may use (`{{customer.company}}`, ...) from its links, parties and
 * the issuer, formatted in the document language. Each source is read from its owning table within the current
 * tenant. Variables without a source are missing from the result (sending is blocked while a used one is missing).
 */
@Injectable()
export class DocumentVariablesService {
  constructor(
    @Inject(ISSUER_PROFILES) private readonly issuerConfig: IssuerProfilesApi,
    @Inject(OUTPUT_LANGUAGE) private readonly outputLanguage: OutputLanguageApi,
    private readonly parties: DocumentPartiesRepository,
    private readonly links: DocumentLinksRepository,
    private readonly records: DocumentRecordsService,
  ) {}

  async resolve(document: DocumentEntity, context: DocumentVariableContext = {}): Promise<Record<string, string>> {
    const language: OutputLanguage =
      normalizeOutputLanguage(document.language) ?? this.outputLanguage.defaultLanguage();
    const format = outputFormatter(language);
    const parties = (context.parties ?? (await this.parties.listForDocument(document.id))).filter(
      (party) => party.status !== DocumentPartyStatus.REPLACED,
    );
    const links = context.links ?? (await this.links.listForDocument(document.id));
    const issuer = this.issuerConfig.getConfig();
    const employee = parties.find(({ kind }) => kind === DocumentPartyKind.EMPLOYEE);
    const customer = parties.find(({ kind }) => kind === DocumentPartyKind.CUSTOMER);
    const values: Partial<Record<DocumentVariable, unknown>> = {
      'document.number': document.number,
      'document.title': document.title,
      'document.date': format.date(context.date ?? document.sentAt ?? new Date()),
      'issuer.name': issuer.name,
      'issuer.address': addressLineOf(issuer, (code) => format.country(code)),
      'issuer.vatId': issuer.vatId,
      'issuer.email': issuer.email,
      'employee.name': employee?.name,
      ...(await this.records.listValues({
        tenantId: getTenantIdOrDefault(),
        language,
        links: firstTargets(links),
        customerUserId: customer?.userId ?? document.customerUserId ?? null,
        employeeUserId: employee?.userId ?? null,
      })),
    };

    return Object.fromEntries(
      Object.entries(values).flatMap(([name, value]) => {
        const text = toDocumentText(value);

        return text ? [[name, text]] : [];
      }),
    );
  }
}
