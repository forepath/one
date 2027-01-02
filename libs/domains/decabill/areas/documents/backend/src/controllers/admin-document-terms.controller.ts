import { type EffectiveDocumentTerms, mapEffectiveDocumentTermsToResponse } from '@decabill/documents-api';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Controller, Get } from '@nestjs/common';

import { DocumentTermsService } from '../services/document-terms.service';

@Controller('admin/billing/document-terms')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminDocumentTermsController {
  constructor(private readonly terms: DocumentTermsService) {}

  /** Default terms of payment and delivery, shown as the inherited value in forms. */
  @Get('defaults')
  @RequireScopes('billing:admin')
  getDefaults(): EffectiveDocumentTerms {
    return mapEffectiveDocumentTermsToResponse(this.terms.getDefaults());
  }
}
