import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { AttachmentResponseDto } from '@forepath/agenstra/frontend/data-access-agent-console';

/** Human-readable file size (B / KB / MB / GB). */
export function formatAttachmentSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes || 0))} B`;

  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;

  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }

  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/**
 * Attachments of a ticket / knowledge page as chips (3.38: key-value data and attachments are chips, not tables):
 * name + size (click downloads), × deletes.
 */
@Component({
  selector: 'framework-attachment-chips',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ag-attachment-chips' },
  templateUrl: './attachment-chips.component.html',
  styleUrl: './attachment-chips.component.scss',
})
export class AttachmentChipsComponent {
  readonly attachments = input<readonly AttachmentResponseDto[]>([]);

  readonly download = output<AttachmentResponseDto>();
  readonly remove = output<AttachmentResponseDto>();

  protected readonly listLabel = $localize`:@@featureAgentConsoleAttachments-list:Attachments`;
  protected readonly downloadLabel = $localize`:@@featureAgentConsoleAttachments-download:Download`;
  protected readonly deleteLabel = $localize`:@@featureAgentConsoleAttachments-delete:Delete attachment`;
  protected readonly size = formatAttachmentSize;
}
