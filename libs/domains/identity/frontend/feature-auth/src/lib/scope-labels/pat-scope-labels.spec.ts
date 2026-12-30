import { filterFpcCheckPickerItems } from '@forepath/shared/frontend/ui-components';

import {
  describePatScope,
  patScopeLevelLabel,
  patScopeTitle,
  toPatScopeOptions,
  toPatScopePickerItems,
} from './pat-scope-labels';

describe('pat-scope-labels', () => {
  it('labels known resources of both consoles and the identity resources', () => {
    expect(describePatScope('invoices:admin')).toEqual({
      scope: 'invoices:admin',
      resource: 'invoices',
      level: 'admin',
      label: 'Invoices',
      description: 'Invoices and credit notes, their documents and sending',
    });
    expect(describePatScope('agent_chats:write').label).toBe('Agent chats');
    expect(describePatScope('websocket:inventory:read')).toEqual(
      expect.objectContaining({ resource: 'websocket:inventory', level: 'read', label: 'Live updates: inventory' }),
    );
    expect(describePatScope('vehicle_telematics:admin').label).toBe('Telematics');
    expect(describePatScope('settings:admin').label).toBe('Settings');
    expect(describePatScope('exchange_rates:admin').label).toBe('Exchange rates');
    expect(describePatScope('webhooks:admin').label).toBe('Webhooks');
  });

  it('falls back to the raw resource for unknown resources and scopes', () => {
    expect(describePatScope('acme_reports:read')).toEqual({
      scope: 'acme_reports:read',
      resource: 'acme_reports',
      level: 'read',
      label: 'acme reports',
      description: null,
    });
    expect(describePatScope('constructor:read').description).toBeNull();
    expect(describePatScope('legacy')).toEqual({
      scope: 'legacy',
      resource: 'legacy',
      level: null,
      label: 'legacy',
      description: null,
    });
  });

  it('builds picker titles with the level', () => {
    expect(patScopeTitle(describePatScope('tickets:write'))).toBe('Tickets: Read and write');
    expect(patScopeTitle(describePatScope('legacy'))).toBe('legacy');
    expect(patScopeLevelLabel(null)).toBe('');
  });

  it('searches the raw scope and the label, not the description', () => {
    const options = toPatScopeOptions([
      { scope: 'agents:read' },
      { scope: 'vehicle_trips:admin' },
      { scope: 'files:admin' },
    ]);
    const items = toPatScopePickerItems(options);
    const ids = (query: string) => filterFpcCheckPickerItems(items, query).map((item) => item.id);

    expect(ids('logbook')).toEqual(['vehicle_trips:admin']);
    expect(ids(' AGENTS ')).toEqual(['agents:read']);
    expect(ids('documents')).toEqual([]);
    expect(ids('')).toHaveLength(3);
  });

  it('shows the MCP scope without a level and keeps it out of select-all', () => {
    const [mcp, tickets] = toPatScopePickerItems(
      toPatScopeOptions([{ scope: 'mcp:write' }, { scope: 'tickets:write' }]),
    );

    expect(mcp).toMatchObject({ label: 'AI access (MCP)', excludeFromSelectAll: true });
    expect(tickets.excludeFromSelectAll).toBeUndefined();
  });
});
