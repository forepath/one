import { Injectable, computed, inject, signal } from '@angular/core';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import type { ConfigurationLayer, ConfigurationTarget, OpencodeConfigDto } from '../../types/configuration.types';
import type { EditorHost, EditorPresentation } from '../../types/editor.types';

/** Which configuration the editor shows, and where it runs. */
@Injectable()
export class EditorContextStore {
  private readonly notify = inject(NOTIFY);
  private readonly host = signal<EditorHost | null>(null);

  readonly layer = computed<ConfigurationLayer>(() => this.host()?.layer() ?? 'global');
  readonly clientId = computed(() => this.host()?.clientId() ?? null);
  readonly agentId = computed(() => this.host()?.agentId() ?? null);
  readonly presentation = computed<EditorPresentation>(() => this.host()?.presentation() ?? 'page');
  readonly target = computed<ConfigurationTarget>(() => ({
    layer: this.layer(),
    clientId: this.clientId(),
    agentId: this.agentId(),
  }));
  /** Only an environment has running MCP servers. */
  readonly showMcpRuntimeAuth = computed(() => this.layer() === 'agent');

  connect(host: EditorHost): void {
    this.host.set(host);
  }

  saved(configuration: OpencodeConfigDto): void {
    // In a modal the surroundings close the dialog and say so themselves.
    if (this.presentation() === 'page') {
      this.notify.success($localize`:@@opencode-saved:Configuration saved.`);
    }

    this.host()?.saved(configuration);
  }

  /**
   * Shows why something failed and answers the text that belongs next to the form: in a modal it stays there while
   * the person tries again, on a page it is a notice.
   */
  reportFailure(message: string): string | null {
    if (this.presentation() === 'modal') return message;

    this.notify.error(message);

    return null;
  }

  editPathFile(path: string): void {
    this.host()?.editPathFile(path);
  }

  openExternalUrl(url: string): void {
    this.host()?.openExternalUrl(url);
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
