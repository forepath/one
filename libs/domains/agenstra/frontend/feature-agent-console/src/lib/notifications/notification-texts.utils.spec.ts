import '@angular/localize/init';

import { workspaceNameOf, workspaceSuffixOf } from './notification-texts.utils';

describe('words of notices', () => {
  const named = { params: { clientName: 'Shop' } } as never;
  const unnamed = { params: {} } as never;

  it('name the workspace when the event knows it', () => {
    expect([workspaceSuffixOf(named), workspaceNameOf(named)]).toEqual([' in Shop', 'Shop']);
    expect([workspaceSuffixOf(unnamed), workspaceNameOf(unnamed)]).toEqual(['', 'a workspace']);
  });
});
