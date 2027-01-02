import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ConfigurationFacade } from '../../state/configuration/configuration.facade';
import type { OpencodeMcpServerStatusDto } from '../../types/configuration.types';
import { parseMcpAuthorizationResponse } from '../../utils/mcp-authorization-response.utils';
import { DraftStore } from '../configuration-editor/draft.store';
import { EditorContextStore } from '../configuration-editor/editor-context.store';

/** State of the MCP servers of an environment and the sign-in to them. */
@Injectable()
export class McpRuntimeStore {
  private readonly draft = inject(DraftStore);
  private readonly context = inject(EditorContextStore);
  private readonly facade = inject(ConfigurationFacade);
  private readonly destroyRef = inject(DestroyRef);

  /** Whitelisted refs the environment's OpenCode did not offer after the last sync (environment layer only). */
  readonly syncUnavailableModels = signal<readonly string[]>([]);
  readonly mcpAuthError = signal<string | null>(null);

  /** Whether the saved configuration reached the Environment's worker (`sync` of the Environment GET/PUT). */
  readonly configSyncStatus = signal<'pending' | 'synced' | 'failed' | null>(null);

  /**
   * MCP authorization runs against the configuration applied on the worker: locked while it is saved or applied
   * (the backend refuses it with 409 meanwhile).
   */
  readonly mcpConfigApplying = computed(() => this.draft.saving() || this.configSyncStatus() === 'pending');

  /** MCP server whose authorization was started here (offers pasting the authorization response). */
  readonly mcpAuthPasteKey = signal<string | null>(null);
  readonly mcpAuthPasteValue = signal('');
  readonly mcpAuthPasteBusy = signal(false);

  /** Live OpenCode MCP statuses (Environment layer only). */
  private readonly mcpRuntimeStatuses = signal<Record<string, OpencodeMcpServerStatusDto>>({});
  private readonly mcpAuthBusyKey = signal<string | null>(null);
  private configSyncPollHandle: number | null = null;

  mcpRuntimeStatusFor(configKey: string): OpencodeMcpServerStatusDto | null {
    return this.mcpRuntimeStatuses()[configKey] ?? null;
  }

  mcpAuthConnected(configKey: string): boolean {
    return this.mcpRuntimeStatusFor(configKey)?.status === 'connected';
  }

  mcpAuthButtonDisabled(configKey: string): boolean {
    return this.mcpAuthBusyKey() === configKey || this.mcpAuthConnected(configKey) || this.mcpConfigApplying();
  }

  refreshStatuses(): void {
    if (!this.context.showMcpRuntimeAuth()) {
      return;
    }

    const clientId = this.context.clientId();
    const agentId = this.context.agentId();

    if (!clientId || !agentId) {
      return;
    }

    this.facade
      .listMcpStatuses(clientId, agentId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (next) => {
          this.mcpRuntimeStatuses.set(next);
        },
        // The status is extra information: without it the page stays as it is.
        error: () => undefined,
      });
  }

  startMcpInteractiveAuth(configKey: string): void {
    if (!this.context.showMcpRuntimeAuth() || this.mcpAuthButtonDisabled(configKey)) {
      return;
    }

    const clientId = this.context.clientId();
    const agentId = this.context.agentId();

    if (!clientId || !agentId) {
      return;
    }

    this.mcpAuthBusyKey.set(configKey);
    this.mcpAuthError.set(null);

    this.facade
      .startMcpAuth(clientId, agentId, configKey)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (started) => {
          this.mcpAuthBusyKey.set(null);
          this.mcpAuthPasteKey.set(configKey);
          this.mcpAuthPasteValue.set('');

          if (started.authorizationUrl && typeof window !== 'undefined') {
            window.open(started.authorizationUrl, '_blank', 'noopener,noreferrer');
          }

          this.pollMcpRuntimeStatusAfterAuth(configKey);
        },
        error: (err: { message?: string; error?: { message?: string } }) => {
          this.mcpAuthError.set(
            err.error?.message ??
              err.message ??
              $localize`:@@opencode-mcpAuthStartFailed:Failed to start MCP authentication`,
          );
          this.mcpAuthBusyKey.set(null);
        },
      });
  }

  /**
   * Completes an authorization whose redirect could not reach Agenstra (e.g. the callback address is not reachable
   * from this browser): the user pastes the address the sign-in ended on; the backend checks it against the started
   * flow (state, issuer) exactly like the redirect.
   */
  completeMcpAuthWithPastedResponse(configKey: string): void {
    const clientId = this.context.clientId();
    const agentId = this.context.agentId();

    if (!this.context.showMcpRuntimeAuth() || !clientId || !agentId || this.mcpAuthPasteBusy()) {
      return;
    }

    const parsed = parseMcpAuthorizationResponse(this.mcpAuthPasteValue());

    if (!parsed.ok) {
      this.mcpAuthError.set(
        parsed.reason === 'denied'
          ? $localize`:@@opencode-mcpAuthPasteDenied:The sign-in was not completed: ${parsed.detail ?? ''}:detail:`
          : parsed.reason === 'empty'
            ? $localize`:@@opencode-mcpAuthPasteEmpty:Paste the address of the page the sign-in ended on.`
            : $localize`:@@opencode-mcpAuthPasteMissing:This address contains no authorization response. Copy the full address from the address bar of that page.`,
      );

      return;
    }

    this.mcpAuthPasteBusy.set(true);
    this.mcpAuthError.set(null);

    this.facade
      .completeMcpAuth(clientId, agentId, configKey, {
        code: parsed.code,
        state: parsed.state,
        ...(parsed.iss ? { iss: parsed.iss } : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (status) => {
          this.mcpAuthPasteBusy.set(false);
          this.mcpAuthPasteKey.set(null);
          this.mcpAuthPasteValue.set('');

          if (status?.name) {
            this.mcpRuntimeStatuses.update((current) => ({ ...current, [status.name]: status }));
          }

          this.refreshStatuses();
        },
        error: (err: { message?: string; error?: { message?: string } }) => {
          this.mcpAuthPasteBusy.set(false);
          this.mcpAuthError.set(
            err.error?.message ??
              err.message ??
              $localize`:@@opencode-mcpAuthPasteFailed:Failed to complete MCP authentication`,
          );
        },
      });
  }

  /** While the configuration is being applied, check its sync state until it is done (then refresh MCP statuses). */
  pollConfigSyncWhilePending(): void {
    this.stopConfigSyncPoll();

    const clientId = this.context.clientId();
    const agentId = this.context.agentId();

    if (
      this.configSyncStatus() !== 'pending' ||
      !this.context.showMcpRuntimeAuth() ||
      !clientId ||
      !agentId ||
      typeof window === 'undefined'
    ) {
      return;
    }

    let attempts = 0;

    this.configSyncPollHandle = window.setInterval(() => {
      attempts += 1;

      if (attempts > 60) {
        this.stopConfigSyncPoll();

        return;
      }

      this.facade
        .load({ layer: 'agent', clientId, agentId })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (dto) => {
            const status = dto.sync?.syncStatus ?? null;

            this.configSyncStatus.set(status);
            this.syncUnavailableModels.set(dto.sync?.unavailableModels ?? []);

            if (status !== 'pending') {
              this.stopConfigSyncPoll();
              this.refreshStatuses();
            }
          },
          error: () => undefined,
        });
    }, 3000);
  }

  stopConfigSyncPoll(): void {
    if (this.configSyncPollHandle !== null && typeof window !== 'undefined') {
      window.clearInterval(this.configSyncPollHandle);
    }

    this.configSyncPollHandle = null;
  }

  private pollMcpRuntimeStatusAfterAuth(configKey: string): void {
    const clientId = this.context.clientId();
    const agentId = this.context.agentId();

    if (!clientId || !agentId || typeof window === 'undefined') {
      return;
    }

    let attempts = 0;
    const maxAttempts = 40;
    const handle = window.setInterval(() => {
      attempts += 1;
      this.facade
        .listMcpStatuses(clientId, agentId)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (next) => {
            this.mcpRuntimeStatuses.set(next);

            if (next[configKey]?.status === 'connected' || attempts >= maxAttempts) {
              window.clearInterval(handle);
            }
          },
          error: () => {
            if (attempts >= maxAttempts) {
              window.clearInterval(handle);
            }
          },
        });
    }, 3000);
  }
}
