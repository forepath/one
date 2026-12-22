import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { NodeAgentsService, type NodeAgentDetail } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import {
  NodeAgentSectionComponent,
  nodeActionPurposeLabel,
  nodeActionStatusLabel,
  nodeActionStatusTone,
} from './node-agent-section.component';

const detail: NodeAgentDetail = {
  id: 'agent-1',
  status: 'enrolled',
  online: true,
  agentVersion: '6.1.0',
  latestVersion: '6.2.0',
  enrolledAt: '2026-12-14T10:00:00Z',
  lastSeenAt: '2026-12-14T10:05:00Z',
  identityRotatedAt: '2026-12-14T10:00:00Z',
  listener: { port: 17443, certificateFingerprint: `sha256:${'a'.repeat(64)}`, lastProbeAt: null, lastProbeOk: null },
  hostFacts: { hostname: 'node-1', os: 'Linux', nodeVersion: '26.13.1' },
};
const actions = [
  {
    id: 'a1',
    kind: 'exec',
    mode: 'durable',
    purpose: 'provisioning-script',
    status: 'failed',
    createdAt: '2026-12-14T10:01:00Z',
    dispatchedAt: null,
    startedAt: null,
    finishedAt: null,
    exitCode: 1,
    stderr: 'boom',
  },
];
const page = { items: actions, total: 1, page: 1, pageSize: 10 };
const notify = {
  success: jest.fn(),
  error: jest.fn(),
  info: jest.fn(),
  warning: jest.fn(),
  result: jest.fn(),
  notify: jest.fn(),
};

function create(service: Partial<Record<keyof NodeAgentsService, jest.Mock>>, adminMode = false) {
  Object.values(notify).forEach((mock) => mock.mockClear());
  TestBed.configureTestingModule({
    imports: [NodeAgentSectionComponent],
    providers: [
      { provide: NodeAgentsService, useValue: service },
      { provide: NotifyService, useValue: notify },
    ],
  });
  const fixture = TestBed.createComponent(NodeAgentSectionComponent);

  fixture.componentInstance.subscriptionId = 's1';
  fixture.componentInstance.itemId = 'i1';
  fixture.componentInstance.adminMode = adminMode;
  fixture.componentInstance.ngOnChanges();
  fixture.detectChanges();

  return fixture;
}

describe('NodeAgentSectionComponent', () => {
  it('shows status, facts and the action history', () => {
    const fixture = create({ getDetail: jest.fn(() => of(detail)), getActions: jest.fn(() => of(page)) });
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(text).toContain('Connected');

    expect(text).toContain('Provisioning script');
    expect(text).toContain('Failed');
    // No admin data and no output for customers.
    expect(text).not.toContain('boom');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="node-agent-revoke"]')).toBeNull();
  });

  it('hides the section for customers when the service has no agent', () => {
    const fixture = create({ getDetail: jest.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))) });

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="node-agent-section"]')).toBeNull();
  });

  it('offers installation to admins when the service has no agent', () => {
    const fixture = create(
      { getDetail: jest.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))) },
      true,
    );
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('[data-testid="node-agent-install"]')).not.toBeNull();
    expect(element.textContent).toContain('This service has no node agent');
  });

  it('gives admins output, update and probe', () => {
    const probe = jest.fn(() => of({ reachable: true, checkedAt: '2026-12-14T10:06:00Z' }));
    const fixture = create({ getDetail: jest.fn(() => of(detail)), getActions: jest.fn(() => of(page)), probe }, true);
    const element = fixture.nativeElement as HTMLElement;

    // Output shows under the row once it was opened.
    expect(element.textContent).not.toContain('boom');
    fixture.componentInstance.toggleOutput(actions[0]);
    fixture.detectChanges();
    expect(element.textContent).toContain('boom');
    expect(element.querySelector('[data-testid="node-agent-update"]')).not.toBeNull();
    fixture.componentInstance.probe();
    expect(probe).toHaveBeenCalledWith('s1', 'i1');
    expect(notify.result).toHaveBeenCalledWith({
      tone: 'success',
      message: expect.stringMatching(/proved the node identity/),
    });
  });

  it('toasts a failed operation and keeps the section free of it', () => {
    const update = jest.fn(() => throwError(() => new HttpErrorResponse({ status: 500 })));
    const fixture = create({ getDetail: jest.fn(() => of(detail)), getActions: jest.fn(() => of(page)), update }, true);

    fixture.componentInstance.update();

    expect(notify.error).toHaveBeenCalledWith('The operation failed.');
    expect(fixture.componentInstance.error()).toBeNull();
    expect(fixture.componentInstance.busy()).toBeNull();
  });

  it('maps statuses and purposes', () => {
    expect(nodeActionStatusTone('succeeded')).toBe('success');
    expect(nodeActionStatusTone('timed_out')).toBe('danger');
    expect(nodeActionStatusTone('running')).toBe('info');
    expect(nodeActionStatusLabel('canceled')).toBe('Canceled');
    expect(nodeActionPurposeLabel('custom-thing')).toBe('custom-thing');
  });

  it('loads pages from the server and searches with debounce', () => {
    jest.useFakeTimers();

    try {
      const getActions = jest.fn(() => of(page));
      const fixture = create({ getDetail: jest.fn(() => of(detail)), getActions }, true);
      const component = fixture.componentInstance;

      // Loaded with the agent (the tab always shows the history).
      expect(getActions).toHaveBeenLastCalledWith('s1', 'i1', { page: 1, pageSize: 10, q: '' }, true);

      component.onPageChange(3);
      expect(getActions).toHaveBeenLastCalledWith('s1', 'i1', { page: 3, pageSize: 10, q: '' }, true);

      component.onQueryChange('provisioning');
      jest.advanceTimersByTime(300);
      expect(getActions).toHaveBeenLastCalledWith('s1', 'i1', { page: 1, pageSize: 10, q: 'provisioning' }, true);

      component.onPageSizeChange(50);
      expect(getActions).toHaveBeenLastCalledWith('s1', 'i1', { page: 1, pageSize: 50, q: 'provisioning' }, true);
      expect(component.actionsTotal()).toBe(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('ignores row activation for customers', () => {
    const customer = create({ getDetail: jest.fn(() => of(detail)), getActions: jest.fn(() => of(page)) });

    customer.componentInstance.toggleOutput(actions[0]);
    expect(customer.componentInstance.expandedId()).toBeNull();
  });
});
