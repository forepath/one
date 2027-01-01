import '@angular/localize/init';

import type { ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';
import type { NotificationFormat, NotificationPresenter } from '@forepath/shared/frontend/feature-notification-center';

import type { DecabillNotificationContext } from '../../notifications/decabill-notification.types';
import { collectContributorPages } from '../contributor-ui.registry';

import { containerManagerContributorUi } from './container-manager.contributor-ui';
import { containerManagerNoticePresenters } from './container-manager.notifications';

jest.mock('../../monaco-editor-wrapper/monaco-editor-wrapper.component', () => ({
  MonacoEditorWrapperComponent: class {},
}));

const NOTICES = [
  'swarm_node_problem',
  'swarm_stack_failed',
  'swarm_unreachable',
  'swarm_majority_at_risk',
  'swarm_volume_waiting',
  'swarm_volume_missing',
  'swarm_volume_outdated',
];

function event(params: ServerNotificationEvent['params']): ServerNotificationEvent {
  return {
    id: 'e',
    type: 'addon.notice',
    severity: 'info',
    occurredAt: '2026-12-31T00:00:00Z',
    params,
    source: 'container-manager',
  };
}

describe('containerManagerContributorUi', () => {
  it('registers the "swarms" pages in both areas', () => {
    const pages = collectContributorPages([containerManagerContributorUi]);

    expect(pages.customer['swarms'].routes.map(({ path, data }) => [path, data])).toEqual([
      ['', undefined],
      [':swarmId', undefined],
    ]);
    expect(pages.admin['swarms'].routes.every(({ data }) => data?.['containerSwarmsAdmin'] === true)).toBe(true);
  });

  it('presents every swarm notice with a link to the swarm', () => {
    const context = { isStaff: () => false, serviceLink: () => null } as DecabillNotificationContext;
    const presenters = containerManagerNoticePresenters(context);

    expect(Object.keys(presenters).sort()).toEqual(
      [
        'container_manager.swarm_started',
        'container_manager.swarm_recovered',
        ...NOTICES.flatMap((code) => [`container_manager.${code}`, `container_manager.${code}.resolved`]),
      ].sort(),
    );

    const presenter = presenters['container_manager.swarm_stack_failed'] as NotificationPresenter;
    const notice = event({ swarmId: 's1', swarm: 'production', stack: 'shop' });
    const message = presenter.message;

    expect(typeof message === 'function' ? message(notice, {} as NotificationFormat) : message).toContain('shop');

    const unreachable = presenters['container_manager.swarm_unreachable'] as NotificationPresenter;
    const text = (cause?: string) =>
      (unreachable.message as (event: ServerNotificationEvent, format: NotificationFormat) => string)(
        event({ swarm: 'production', ...(cause ? { cause } : {}) }),
        {} as NotificationFormat,
      );

    expect(text('majority_lost')).toContain('lost their majority');
    expect(text()).toContain('No manager of the swarm production answers');
    expect(presenter.link?.(notice)).toEqual({ commands: ['/addons', 'swarms', 's1'] });
    expect(presenter.link?.(event({}))).toEqual({ commands: ['/addons', 'swarms'] });
  });
});
