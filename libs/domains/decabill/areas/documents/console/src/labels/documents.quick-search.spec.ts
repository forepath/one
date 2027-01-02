import type { QuickSearchTarget } from '@forepath/shared/frontend/util-contributor-ui';

import { documentsQuickSearch } from './documents.quick-search';

describe('documentsQuickSearch', () => {
  const kinds = documentsQuickSearch();
  const open = (kind: string, area: string) => kinds[kind].link({ id: 'x', area } as QuickSearchTarget).commands;

  it('opens documents in the area of the person', () => {
    expect(open('documents', 'admin')).toEqual(['/administration/documents', 'x']);
    expect(open('documents', 'customer')).toEqual(['/documents', 'x']);
  });

  it('opens templates and building blocks in the administration', () => {
    expect(open('document-templates', 'admin')).toEqual(['/administration/documents/templates', 'x']);
    expect(open('document-building-blocks', 'admin')).toEqual(['/administration/documents/building-blocks', 'x']);
  });
});
