import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SharedAppIllustrationComponent } from '@forepath/shared/frontend/feature-landingpage';
import {
  FpcBadgeComponent,
  FpcLaneHeaderComponent,
  FpcListComponent,
  FpcListItemComponent,
} from '@forepath/shared/frontend/ui-components';

/** AgentCTX scene: the `.agenstra/` context in the repository and the assistant configs it keeps in sync. */
@Component({
  selector: 'framework-portal-agentctx-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SharedAppIllustrationComponent,
    FpcBadgeComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListItemComponent,
  ],
  templateUrl: './agentctx-illustration.component.html',
  styleUrl: './agentctx-illustration.component.scss',
})
export class AgentctxIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly files = [
    { name: '.agenstra', icon: 'bi-folder2-open', depth: 0, active: false, generated: false },
    { name: 'context', icon: 'bi-folder2-open', depth: 0.75, active: false, generated: false },
    { name: 'architecture.md', icon: 'bi-markdown', depth: 1.5, active: false, generated: false },
    { name: 'coding-style.md', icon: 'bi-markdown', depth: 1.5, active: false, generated: false },
    { name: 'security.md', icon: 'bi-markdown', depth: 1.5, active: true, generated: false },
    { name: 'documentation.md', icon: 'bi-markdown', depth: 1.5, active: false, generated: false },
    { name: '.github', icon: 'bi-folder2', depth: 0, active: false, generated: false },
    { name: 'copilot-instructions.md', icon: 'bi-markdown', depth: 0.75, active: false, generated: true },
    { name: 'AGENTS.md', icon: 'bi-markdown', depth: 0, active: false, generated: true },
    { name: 'opencode.json', icon: 'bi-filetype-json', depth: 0, active: false, generated: true },
  ];

  protected readonly targets = [
    { name: 'OpenCode', file: 'opencode.json, AGENTS.md' },
    { name: 'GitHub Copilot', file: 'copilot-instructions.md' },
  ];
}
