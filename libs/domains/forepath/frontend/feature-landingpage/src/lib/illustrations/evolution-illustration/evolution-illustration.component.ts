import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SharedAppIllustrationComponent } from '@forepath/shared/frontend/feature-landingpage';

interface PipelineStep {
  name: string;
  duration: string;
}

/**
 * Company evolution scene: one routine change done three ways, by hand (2016), through a pipeline
 * (2023) and by a coding agent with an engineer's review (2025).
 */
@Component({
  selector: 'framework-forepath-evolution-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SharedAppIllustrationComponent],
  templateUrl: './evolution-illustration.component.html',
  styleUrl: './evolution-illustration.component.scss',
})
export class EvolutionIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly terminalLines = ['ssh web-01', 'certbot renew', 'systemctl reload nginx'];
  protected readonly pipelineSteps: readonly PipelineStep[] = [
    { name: 'Plan', duration: '1 min' },
    { name: 'Apply', duration: '14 min' },
    { name: 'Verify', duration: '3 min' },
  ];
}
