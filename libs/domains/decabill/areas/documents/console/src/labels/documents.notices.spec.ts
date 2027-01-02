import type { ServerNotificationEvent } from '@forepath/shared/frontend/util-contributor-ui';

import { documentsNotices } from './documents.notices';

describe('documentsNotices', () => {
  const event = (type: string, data: Record<string, unknown>) =>
    ({ type, params: data }) as unknown as ServerNotificationEvent;
  const invited = event('document.party.invited', { documentId: 'abcdefgh-1', number: 'DOC-1' });
  const completed = event('document.completed', { documentId: 'abcdefgh-1' });
  const linksFor = (isStaff: boolean) => {
    const { events = {} } = documentsNotices({ isStaff: () => isStaff, serviceLink: () => null });

    return [invited, completed, event('document.completed', {})].map((one) => events[one.type].link?.(one));
  };

  it('sends staff to the page for signing', () => {
    expect(linksFor(true)).toEqual([
      { commands: ['/administration/documents', 'abcdefgh-1', 'sign'] },
      { commands: ['/administration/documents', 'abcdefgh-1'] },
      { commands: ['/administration/documents'] },
    ]);
  });

  it('sends customers to their own documents', () => {
    expect(linksFor(false)).toEqual([
      { commands: ['/documents', 'abcdefgh-1'] },
      { commands: ['/documents', 'abcdefgh-1'] },
      { commands: ['/documents'] },
    ]);
  });
});
