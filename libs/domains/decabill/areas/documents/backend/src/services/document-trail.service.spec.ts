import { documentEntity, EMPLOYEE_ID } from '../testing/admin-documents.testing';

import { DocumentTrailService } from './document-trail.service';

describe('DocumentTrailService', () => {
  const auditLog = { log: jest.fn() };
  const search = { scheduleUpsert: jest.fn(), scheduleDelete: jest.fn() };

  it('records who changed which document', async () => {
    const document = documentEntity({ customerUserId: 'customer-1' });

    await new DocumentTrailService(auditLog as never).record('document.void', 'Voided', document, EMPLOYEE_ID, {
      reason: 'typo',
    });

    expect(auditLog.log).toHaveBeenCalledWith({
      process: 'document.void',
      level: 'info',
      message: 'Voided',
      userId: 'customer-1',
      context: {
        reason: 'typo',
        adminUserId: EMPLOYEE_ID,
        documentId: document.id,
        number: 'DOC-2026-00001',
        tenantId: 'default',
      },
    });
  });

  it('only keeps the index when there is a search', () => {
    const trail = new DocumentTrailService(auditLog as never, search as never);

    trail.index(documentEntity());
    trail.removeFromIndex('d1');
    expect(search.scheduleUpsert).toHaveBeenCalledWith('documents', expect.objectContaining({ title: 'Contract' }));
    expect(search.scheduleDelete).toHaveBeenCalledWith('documents', 'd1');

    expect(() => new DocumentTrailService(auditLog as never).index(documentEntity())).not.toThrow();
  });
});
