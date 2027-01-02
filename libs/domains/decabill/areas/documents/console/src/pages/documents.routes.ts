import { inject } from '@angular/core';
import { type Route, Router } from '@angular/router';
import { buildPageTitle } from '@forepath/decabill/frontend/util-configuration';
import { provideFpcControlSize } from '@forepath/shared/frontend/ui-components';

import { ADMIN_DOCUMENTS_SECTION_KEY } from '../constants/admin-documents-routing.constants';
import { adminDocumentsLegacyTabRedirect } from '../guards/legacy-documents-tab.guard';
import { documentUnsavedChangesGuard } from '../guards/unsaved-changes.guard';
import type { DocumentsRouteGuards } from '../types/documents-routes.types';

/**
 * The pages for customers, staff and external signers. Put them after other pages below `administration/documents`,
 * because the page of a document takes every name there.
 */
export function createDocumentsRoutes(canActivate: DocumentsRouteGuards): Route[] {
  return [
    {
      // Signing link of external signers: open to anonymous and signed-in visitors alike (no guard).
      path: 'sign/:token',
      loadComponent: () =>
        import('./public-signing-page/public-signing-page.component').then((m) => m.PublicSigningPageComponent),
      title: () => buildPageTitle($localize`:@@documents-signing-publicPage:Sign document`),
      providers: [provideFpcControlSize('md')],
    },
    {
      // Documents of the customer: signature requests, copies and shared documents; signing on the detail page.
      path: 'documents',
      canActivate: canActivate.customer,
      children: [
        {
          path: '',
          pathMatch: 'full',
          loadComponent: () =>
            import('./customer-documents-page/customer-documents-page.component').then(
              (m) => m.CustomerDocumentsPageComponent,
            ),
          title: () => buildPageTitle($localize`:@@documents-pages-documentsPage:Documents`),
        },
        {
          path: ':id',
          loadComponent: () =>
            import('./customer-document-detail-page/customer-document-detail-page.component').then(
              (m) => m.CustomerDocumentDetailPageComponent,
            ),
          title: () => buildPageTitle($localize`:@@documents-pages-documentPage:Document`),
        },
      ],
    },
    {
      // Documents, templates and building blocks (publishing templates / blocks: admins only, checked in the page).
      path: 'administration/documents',
      canActivate: canActivate.staff,
      children: [
        {
          path: '',
          pathMatch: 'full',
          // Old `?tab=templates|building-blocks` links of the former tab page open the list pages.
          canActivate: [adminDocumentsLegacyTabRedirect],
          loadComponent: () =>
            import('./admin-documents-page/admin-documents-page.component').then((m) => m.AdminDocumentsPageComponent),
          data: { [ADMIN_DOCUMENTS_SECTION_KEY]: 'documents' },
          title: () => buildPageTitle($localize`:@@documents-pages-adminDocumentsPage:Documents`),
        },
        {
          // "New document" is a dialog of the documents list: old links open it there (link / template kept).
          path: 'new',
          pathMatch: 'full',
          redirectTo: ({ queryParams }) =>
            inject(Router).createUrlTree(['/administration/documents'], {
              queryParams: { ...queryParams, new: '1' },
            }),
        },
        {
          path: 'templates',
          pathMatch: 'full',
          loadComponent: () =>
            import('./admin-documents-page/admin-documents-page.component').then((m) => m.AdminDocumentsPageComponent),
          data: { [ADMIN_DOCUMENTS_SECTION_KEY]: 'templates' },
          title: () => buildPageTitle($localize`:@@documents-pages-adminDocumentTemplatesPage:Templates`),
        },
        {
          path: 'building-blocks',
          pathMatch: 'full',
          loadComponent: () =>
            import('./admin-documents-page/admin-documents-page.component').then((m) => m.AdminDocumentsPageComponent),
          data: { [ADMIN_DOCUMENTS_SECTION_KEY]: 'building-blocks' },
          title: () => buildPageTitle($localize`:@@documents-pages-adminDocumentBlocksPage:Building blocks`),
        },
        {
          path: 'templates/:id',
          canDeactivate: [documentUnsavedChangesGuard],
          loadComponent: () =>
            import('./document-template-editor-page/document-template-editor-page.component').then(
              (m) => m.DocumentTemplateEditorPageComponent,
            ),
          title: () => buildPageTitle($localize`:@@documents-pages-adminDocumentTemplatePage:Template`),
        },
        {
          path: 'building-blocks/:id',
          canDeactivate: [documentUnsavedChangesGuard],
          loadComponent: () =>
            import('./document-building-block-editor-page/document-building-block-editor-page.component').then(
              (m) => m.DocumentBuildingBlockEditorPageComponent,
            ),
          title: () => buildPageTitle($localize`:@@documents-pages-adminDocumentBlockPage:Building block`),
        },
        {
          // "My signatures": the employee signs their own party.
          path: ':id/sign',
          loadComponent: () =>
            import('./employee-signing-page/employee-signing-page.component').then(
              (m) => m.EmployeeSigningPageComponent,
            ),
          title: () => buildPageTitle($localize`:@@documents-pages-adminDocumentSignPage:Sign document`),
        },
        {
          path: ':id',
          canDeactivate: [documentUnsavedChangesGuard],
          loadComponent: () =>
            import('./document-detail-page/document-detail-page.component').then((m) => m.DocumentDetailPageComponent),
          title: () => buildPageTitle($localize`:@@documents-pages-adminDocumentPage:Document`),
        },
      ],
    },
  ];
}
