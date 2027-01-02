import { DocumentBlockType, type DocumentEventType, DocumentPartyKind } from '@decabill/documents-api';
import { CUSTOMERS, type CustomersApi, EMPLOYEES, type EmployeesApi } from '@decabill/profiles-api';
import { USERS, type UsersApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Optional } from '@nestjs/common';

import type { DocumentPartyEntity } from '../../entities/document-party.entity';
import type { DocumentSignatureEntity } from '../../entities/document-signature.entity';
import type { DocumentEntity } from '../../entities/document.entity';
import { DocumentCompletionRepository } from '../../repositories/document-completion.repository';
import { DocumentEventsRepository } from '../../repositories/document-events.repository';
import type { ProtocolSignature } from '../../types/document-protocol.types';
import { evidenceOf } from '../../utils/signed-document.utils';

/** Who signed what when, as the last pages of a signed document print it. */
@Injectable()
export class DocumentProtocolDetailsService {
  constructor(
    private readonly documents: DocumentCompletionRepository,
    private readonly events: DocumentEventsRepository,
    @Optional() @Inject(USERS) private readonly users?: UsersApi,
    @Optional() @Inject(CUSTOMERS) private readonly customers?: CustomersApi,
    @Optional() @Inject(EMPLOYEES) private readonly employees?: EmployeesApi,
  ) {}

  /** Number, version and name of the template. `null` for documents without one. */
  async templateLabel(document: DocumentEntity): Promise<string | null> {
    const found = document.templateVersionId
      ? await this.documents.findTemplateVersion(document.templateVersionId, document.tenantId)
      : null;

    return found && `${found.template.number} v${found.version.version} (${found.template.name})`;
  }

  /** Numbers and versions of the building blocks, each once. */
  async buildingBlockLabels(document: DocumentEntity): Promise<string[]> {
    const used = (document.frozenDefinition?.blocks ?? []).flatMap((block) =>
      block.type === DocumentBlockType.BUILDING_BLOCK ? [block] : [],
    );

    if (!used.length) return [];

    const rows = await this.documents.listBuildingBlocks(
      [...new Set(used.map((block) => block.buildingBlockId))],
      document.tenantId,
    );
    const numbers = new Map(rows.map((row) => [row.id, row.number]));
    const labels = used.map((block) => {
      const number = numbers.get(block.buildingBlockId) ?? block.buildingBlockId.slice(0, 8);

      return block.version ? `${number} v${block.version}` : number;
    });

    return [...new Set(labels)];
  }

  async listSignatures(
    document: DocumentEntity,
    ordered: DocumentPartyEntity[],
    evidenceByParty: Map<string, DocumentSignatureEntity>,
    images: Map<string, Buffer>,
  ): Promise<ProtocolSignature[]> {
    const roleLabels = new Map(
      (document.frozenDefinition?.roles ?? document.definition?.roles ?? []).map((role) => [role.key, role.label]),
    );
    const result: ProtocolSignature[] = [];

    for (const party of ordered) {
      const row = evidenceOf(evidenceByParty, party.id);

      result.push({
        partyId: party.id,
        roleLabel: roleLabels.get(party.roleKey ?? '') ?? party.roleKey ?? '',
        kind: party.kind,
        accountNumber: await this.accountNumber(party),
        name: row.signerName,
        email: row.signerEmail,
        signedAt: row.signedAt,
        timeZone: row.timeZone,
        location: row.location,
        method: row.method,
        authMethod: row.authMethod,
        ipAddress: row.ipAddress,
        userAgent: row.userAgent,
        signatureId: row.id,
        keyFingerprint: row.keyFingerprint,
        certificateSerial: row.certificateSerial,
        consentVersion: row.consentVersion,
        uploadedByName: row.uploadedByUserId ? await this.userLabel(row.uploadedByUserId) : null,
        signatureImage: images.get(row.signatureImageStorageKey ?? '') ?? null,
      });
    }

    return result;
  }

  async listEvents(
    document: DocumentEntity,
    parties: DocumentPartyEntity[],
  ): Promise<Array<{ type: DocumentEventType; at: Date; partyName?: string | null; ipAddress?: string | null }>> {
    const names = new Map(parties.map((party) => [party.id, party.name]));

    return (await this.events.listForDocument(document.id)).map((event) => ({
      type: event.type,
      at: event.createdAt,
      partyName: event.partyId ? (names.get(event.partyId) ?? null) : null,
      ipAddress: event.ipAddress ?? null,
    }));
  }

  private async accountNumber({ kind, userId }: DocumentPartyEntity): Promise<string | null> {
    if (!userId) return null;

    if (kind === DocumentPartyKind.CUSTOMER) {
      return (await this.customers?.findByUserId(userId))?.customerNumber ?? null;
    }

    return kind === DocumentPartyKind.EMPLOYEE
      ? ((await this.employees?.findByUserId(userId))?.employeeNumber ?? null)
      : null;
  }

  private async userLabel(userId: string): Promise<string> {
    const user = await this.users?.findByIdForTenant(userId);

    return user?.email ?? userId;
  }
}
