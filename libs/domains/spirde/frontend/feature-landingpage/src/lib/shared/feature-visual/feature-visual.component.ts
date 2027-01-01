import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type SpirdeVisualKind =
  | 'monitoring'
  | 'alerts'
  | 'updates'
  | 'antivirus'
  | 'backups'
  | 'network'
  | 'apps'
  | 'containers'
  | 'dns'
  | 'domains'
  | 'interconnect'
  | 'one-bill'
  | 'two-bills'
  | 'days';

/** Small drawn scene of a feature. Decoration only: the text next to it says the same. */
@Component({
  selector: 'framework-spirde-feature-visual',
  standalone: true,
  imports: [],
  templateUrl: './feature-visual.component.html',
  styleUrl: './feature-visual.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeFeatureVisualComponent {
  readonly kind = input.required<SpirdeVisualKind>();

  protected readonly updates = ['openssl', 'linux-image', 'nginx'];
  protected readonly ports = [
    { port: '22', open: false },
    { port: '443', open: true },
    { port: '5432', open: false },
  ];
  protected readonly records = [
    { type: 'A', name: 'app.example.com', value: '203.0.113.10' },
    { type: 'MX', name: 'example.com', value: '10 mail' },
    { type: 'TXT', name: '_dmarc.example.com', value: 'v=DMARC1' },
  ];
  protected readonly domains = [
    { ending: '.com', name: 'example.com' },
    { ending: '.net', name: 'example.net' },
    { ending: '.dev', name: 'example.dev' },
  ];
  protected readonly apps = [
    'cloud',
    'git',
    'shield-lock',
    'bar-chart',
    'database',
    'journal-text',
    'chat-dots',
    'globe2',
  ];
  protected readonly nodes = [
    { x: -20, y: 120 },
    { x: 60, y: 52 },
    { x: 150, y: 126 },
    { x: 232, y: 58 },
    { x: 320, y: 112 },
    { x: 404, y: 48 },
    { x: 490, y: 122 },
    { x: 572, y: 56 },
    { x: 660, y: 110 },
  ];
  protected readonly links = [
    [0, 1],
    [1, 2],
    [1, 3],
    [2, 4],
    [3, 4],
    [3, 5],
    [4, 6],
    [5, 6],
    [5, 7],
    [7, 8],
  ].map(([from, to]) => `M${this.nodes[from].x},${this.nodes[from].y}L${this.nodes[to].x},${this.nodes[to].y}`);
  /** Example month: ordered on the 19th. */
  protected readonly days = Array.from({ length: 30 }, (_, index) => index >= 18);
}
