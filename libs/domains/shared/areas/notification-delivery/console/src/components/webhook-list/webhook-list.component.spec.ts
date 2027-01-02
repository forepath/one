import { TestBed } from '@angular/core/testing';

import { createTestWebhook, provideMatchMedia, provideWebhookTokens } from '../../testing/webhooks.testing';

import { WebhookListComponent } from './webhook-list.component';

describe('WebhookListComponent', () => {
  const create = (inputs: Record<string, unknown> = {}, hasWorkspaces = false) => {
    provideMatchMedia();
    TestBed.configureTestingModule({ providers: [provideWebhookTokens({ hasWorkspaces })] });
    const fixture = TestBed.createComponent(WebhookListComponent);
    const values = { webhooks: [createTestWebhook()], pageSize: 25, ...inputs };

    for (const [name, value] of Object.entries(values)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();

    return { component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  };

  it('shows each webhook with its state and the names of its events', () => {
    const { element } = create({ webhooks: [createTestWebhook({ enabled: false, disabledReason: 'errors' })] });

    expect(element.textContent).toContain('Shop');
    expect(element.textContent).toContain('https://example.com/hook');
    expect(element.innerHTML).toContain('Disabled: errors');
    expect(element.querySelector('[title="Order placed"]')?.textContent).toBe('1');
  });

  it.each([
    [null, 'All clients'],
    ['c1', 'Alpha'],
    ['gone', 'N/A'],
  ])('names the workspace %s', (clientId, name) => {
    expect(create({ webhooks: [createTestWebhook({ clientId })] }, true).element.textContent).toContain(name);
  });

  it('has no column for workspaces without them', () => {
    expect(create().element.textContent).not.toContain('All clients');
  });

  it('opens the form for a new webhook', () => {
    const { component, element } = create();
    const added = jest.fn();

    component.added.subscribe(added);
    element.querySelector<HTMLButtonElement>('button[aria-label="Add webhook"]')?.click();

    expect(added).toHaveBeenCalled();
  });

  it('says so if there are none, or why they are missing', () => {
    expect(create({ webhooks: [] }).element.textContent).toContain('No webhooks yet');
    TestBed.resetTestingModule();
    expect(create({ webhooks: [], error: 'Database down' }).element.textContent).toContain('Database down');
  });

  it('runs a bulk action', () => {
    const { component, element } = create({ selected: ['w1'] });
    const chosen = jest.fn();

    component.bulkChosen.subscribe(chosen);
    element.querySelector<HTMLButtonElement>('[data-testid="webhook-manager-bulk-disable"] button')?.click();

    expect(chosen).toHaveBeenCalledWith('disable');
  });
});
