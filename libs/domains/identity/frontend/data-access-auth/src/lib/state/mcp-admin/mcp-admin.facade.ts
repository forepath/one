import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import type { McpActivityQuery, UpdateMcpSettings } from '../../types/mcp.types';

import { loadMcpActivity, loadMcpOperations, loadMcpSettings, updateMcpSettings } from './mcp-admin.actions';
import { selectMcpAdminState } from './mcp-admin.selectors';

@Injectable()
export class McpAdminFacade {
  private readonly store = inject(Store);

  readonly state = this.store.selectSignal(selectMcpAdminState);

  loadSettings(): void {
    this.store.dispatch(loadMcpSettings());
  }

  updateSettings(changes: UpdateMcpSettings): void {
    this.store.dispatch(updateMcpSettings({ changes }));
  }

  loadOperations(): void {
    this.store.dispatch(loadMcpOperations());
  }

  loadActivity(query: McpActivityQuery): void {
    this.store.dispatch(loadMcpActivity({ query }));
  }
}
