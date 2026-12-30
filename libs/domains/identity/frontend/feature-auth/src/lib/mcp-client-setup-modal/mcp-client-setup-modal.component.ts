import { ChangeDetectionStrategy, Component, computed, inject, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IDENTITY_AUTH_ENVIRONMENT } from '@forepath/identity/frontend';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { copyToClipboard, mcpClientSetups, mcpServerName, mcpServerUrl } from './mcp-client-setups';

/** "Connect an AI client": server address and the ready-made configuration of the chosen client. */
@Component({
  selector: 'identity-auth-mcp-client-setup-modal',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './mcp-client-setup-modal.component.html',
  styleUrl: './mcp-client-setup-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IdentityMcpClientSetupModalComponent {
  private readonly environment = inject(IDENTITY_AUTH_ENVIRONMENT);

  readonly open = model(false);
  readonly clientId = model('claude-code');

  readonly url = mcpServerUrl(this.environment);
  readonly setups = mcpClientSetups(this.url, mcpServerName(this.environment.productName));
  readonly setup = computed(() => this.setups.find((item) => item.id === this.clientId()) ?? this.setups[0]);
  readonly copied = signal(false);

  selectClient(id: string): void {
    this.clientId.set(id);
    this.copied.set(false);
  }

  async copy(): Promise<void> {
    this.copied.set(await copyToClipboard(this.setup().snippet));
  }
}
