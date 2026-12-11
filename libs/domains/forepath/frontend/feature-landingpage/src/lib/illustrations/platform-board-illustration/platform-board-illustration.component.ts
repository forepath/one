import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { SharedAppIllustrationComponent } from '@forepath/shared/frontend/feature-landingpage';

type Visibility = 'always' | 'monolith' | 'split' | 'observe' | 'extend';
type ServiceState = 'idle' | 'building' | 'live';
type CursorId = 'forepath' | 'team';
type CursorTarget = 'rest' | 'decision' | 'approve' | 'monolith' | 'services' | 'observability' | 'agents';

interface BoardNode {
  id: string;
  icon: string;
  title: string;
  detail: string;
  /** Board coordinates (px) of the card's top-left corner; every card is `NODE_HEIGHT` tall. */
  x: number;
  y: number;
  width: number;
  show: Visibility;
  /** Services carry a build/deploy chip. */
  service?: boolean;
  /** Supporting detail on the right; it runs off screen in the hero, so it stays quiet. */
  muted?: boolean;
}

interface BoardEdge {
  from: string;
  to: string;
  show: Visibility;
  /** Carries traffic particles while the platform is operated. */
  traffic?: boolean;
  dashed?: boolean;
}

/** Everything that changes over the loop. Each frame only lists what differs from the one before. */
interface BoardState {
  /** Active step: Advise, Build, Operate, Extend. */
  phase: number;
  approved: boolean;
  split: boolean;
  services: ServiceState;
  observe: boolean;
  extend: boolean;
  cursors: Record<CursorId, CursorTarget>;
  click: CursorId | null;
  durationMs: number;
}

interface Point {
  x: number;
  y: number;
}

const NODE_HEIGHT = 64;
const BOARD_WIDTH = 1200;
const BOARD_HEIGHT = 664;
const PHASES = ['Advise', 'Build', 'Operate', 'Extend'];
// Everything the cursors touch sits in the left half: in the hero the board runs off the right edge.
const NODES: readonly BoardNode[] = [
  {
    id: 'users',
    icon: 'bi-people',
    title: 'Customers',
    detail: 'Web and mobile',
    x: 24,
    y: 300,
    width: 124,
    show: 'always',
  },
  {
    id: 'gateway',
    icon: 'bi-shield-lock',
    title: 'Gateway',
    detail: 'TLS, WAF',
    x: 172,
    y: 300,
    width: 136,
    show: 'always',
  },
  {
    id: 'monolith',
    icon: 'bi-box',
    title: 'Legacy monolith',
    detail: '1 release a month',
    x: 332,
    y: 300,
    width: 180,
    show: 'monolith',
  },
  {
    id: 'portal',
    icon: 'bi-window',
    title: 'Customer portal',
    detail: 'Angular',
    x: 332,
    y: 180,
    width: 180,
    show: 'split',
    service: true,
  },
  {
    id: 'billing',
    icon: 'bi-credit-card',
    title: 'Billing API',
    detail: 'Java',
    x: 332,
    y: 300,
    width: 180,
    show: 'split',
    service: true,
  },
  {
    id: 'worker',
    icon: 'bi-gear',
    title: 'Worker',
    detail: 'TypeScript',
    x: 332,
    y: 420,
    width: 180,
    show: 'split',
    service: true,
  },
  {
    id: 'observability',
    icon: 'bi-activity',
    title: 'Observability',
    detail: 'p95 182 ms, 0 alerts',
    x: 548,
    y: 150,
    width: 176,
    show: 'observe',
  },
  {
    id: 'database',
    icon: 'bi-database',
    title: 'PostgreSQL',
    detail: 'HA, tested backups',
    x: 548,
    y: 300,
    width: 176,
    show: 'always',
  },
  {
    id: 'agents',
    icon: 'bi-robot',
    title: 'Agenstra agents',
    detail: 'Guardrails, audit trail',
    x: 548,
    y: 450,
    width: 176,
    show: 'extend',
  },
  {
    id: 'backups',
    icon: 'bi-cloud-check',
    title: 'Off-site backups',
    detail: 'Restore tested weekly',
    x: 772,
    y: 228,
    width: 180,
    show: 'always',
    muted: true,
  },
  {
    id: 'oncall',
    icon: 'bi-telephone',
    title: 'On-call',
    detail: 'Runbooks, 24/7',
    x: 772,
    y: 380,
    width: 180,
    show: 'always',
    muted: true,
  },
  {
    id: 'region',
    icon: 'bi-globe2',
    title: 'Second region',
    detail: 'Planned for Q3',
    x: 1000,
    y: 300,
    width: 170,
    show: 'always',
    muted: true,
  },
];
const EDGES: readonly BoardEdge[] = [
  { from: 'users', to: 'gateway', show: 'always', traffic: true },
  { from: 'gateway', to: 'monolith', show: 'monolith' },
  { from: 'monolith', to: 'database', show: 'monolith' },
  { from: 'gateway', to: 'portal', show: 'split', traffic: true },
  { from: 'gateway', to: 'billing', show: 'split', traffic: true },
  { from: 'gateway', to: 'worker', show: 'split' },
  { from: 'portal', to: 'database', show: 'split' },
  { from: 'billing', to: 'database', show: 'split', traffic: true },
  { from: 'worker', to: 'database', show: 'split' },
  { from: 'portal', to: 'observability', show: 'observe', dashed: true },
  { from: 'billing', to: 'observability', show: 'observe', dashed: true },
  { from: 'worker', to: 'agents', show: 'extend', traffic: true },
  { from: 'database', to: 'backups', show: 'always', dashed: true },
  { from: 'backups', to: 'region', show: 'always', dashed: true },
  { from: 'database', to: 'oncall', show: 'always', dashed: true },
];
/** Cursor tip positions on the board. */
const TARGETS: Record<CursorTarget | 'teamRest', Point> = {
  rest: { x: 300, y: 590 },
  teamRest: { x: 110, y: 612 },
  decision: { x: 170, y: 118 },
  approve: { x: 252, y: 179 },
  monolith: { x: 430, y: 334 },
  services: { x: 440, y: 214 },
  observability: { x: 640, y: 184 },
  agents: { x: 640, y: 484 },
};
const INITIAL: BoardState = {
  phase: 0,
  approved: false,
  split: false,
  services: 'idle',
  observe: false,
  extend: false,
  cursors: { forepath: 'rest', team: 'rest' },
  click: null,
  durationMs: 1500,
};
/**
 * The loop: ForePath proposes splitting the monolith and your team approves it (Advise), the
 * services are built and go live (Build), traffic flows and is observed (Operate), and Agenstra
 * agents join the platform (Extend). Then the board resets. The first frame is the prerendered one.
 */
const FRAMES: readonly BoardState[] = buildFrames([
  {},
  { cursors: { forepath: 'decision', team: 'rest' }, durationMs: 1100 },
  { cursors: { forepath: 'decision', team: 'approve' }, durationMs: 1000 },
  { approved: true, click: 'team', durationMs: 1100 },
  { cursors: { forepath: 'monolith', team: 'rest' }, durationMs: 1000 },
  { split: true, click: 'forepath', durationMs: 1300 },
  { phase: 1, services: 'building', cursors: { forepath: 'services', team: 'rest' }, durationMs: 1600 },
  { services: 'live', durationMs: 1200 },
  { phase: 2, observe: true, cursors: { forepath: 'services', team: 'observability' }, durationMs: 2400 },
  { phase: 3, cursors: { forepath: 'agents', team: 'observability' }, durationMs: 1000 },
  { extend: true, click: 'forepath', durationMs: 1400 },
  { cursors: { forepath: 'rest', team: 'rest' }, durationMs: 2800 },
]);
/** Shown without animation (reduced motion): the finished, operated and extended platform. */
const STATIC_FRAME = FRAMES.length - 1;

/**
 * Hero scene for ForePath: your team's architecture board, shared with ForePath. Two live cursors
 * take a legacy platform through Advise, Build, Operate and Extend. It shows ForePath working inside
 * your environment next to your people, rather than a ForePath product.
 */
@Component({
  selector: 'framework-forepath-platform-board-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SharedAppIllustrationComponent],
  templateUrl: './platform-board-illustration.component.html',
  styleUrl: './platform-board-illustration.component.scss',
})
export class PlatformBoardIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly boardWidth = BOARD_WIDTH;
  protected readonly boardHeight = BOARD_HEIGHT;
  protected readonly phases = PHASES;
  protected readonly nodes = NODES;
  protected readonly edges = EDGES.map((edge) => {
    const path = edgePath(edge);

    return { ...edge, id: `${edge.from}-${edge.to}`, path, offsetPath: `path('${path}')` };
  });
  protected readonly trafficEdges = this.edges.filter((edge) => edge.traffic);
  protected readonly particleDelays = ['0s', '-0.8s', '-1.6s'];

  private readonly frameIndex = signal(0);

  protected readonly state = computed(() => FRAMES[this.frameIndex()]);
  protected readonly cursors = computed(() => {
    const { cursors } = this.state();

    return [
      {
        id: 'team' as const,
        label: 'Your team',
        point: tipOffset(TARGETS[cursors.team === 'rest' ? 'teamRest' : cursors.team]),
      },
      { id: 'forepath' as const, label: 'ForePath', point: tipOffset(TARGETS[cursors.forepath]) },
    ];
  });

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;

    inject(DestroyRef).onDestroy(() => clearTimeout(timer));

    afterNextRender(() => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        this.frameIndex.set(STATIC_FRAME);

        return;
      }

      const advance = () => {
        timer = setTimeout(() => {
          this.frameIndex.update((index) => (index + 1) % FRAMES.length);
          advance();
        }, this.state().durationMs);
      };

      advance();
    });
  }

  protected isVisible(show: Visibility): boolean {
    const state = this.state();

    switch (show) {
      case 'monolith':
        return !state.split;
      case 'split':
        return state.split;
      case 'observe':
        return state.observe;
      case 'extend':
        return state.extend;
      default:
        return true;
    }
  }
}

/** Fills in every frame from the one before, so the timeline only lists changes. */
function buildFrames(steps: readonly Partial<BoardState>[]): BoardState[] {
  const frames: BoardState[] = [];

  steps.reduce<BoardState>((previous, step) => {
    const frame = { ...previous, click: null, durationMs: INITIAL.durationMs, ...step };

    frames.push(frame);

    return frame;
  }, INITIAL);

  return frames;
}

/** Curve from the right edge of one card to the left edge of the next, in board pixels. */
function edgePath(edge: BoardEdge): string {
  const from = NODES.find((node) => node.id === edge.from);
  const to = NODES.find((node) => node.id === edge.to);

  if (!from || !to) {
    return '';
  }

  const start = { x: from.x + from.width, y: from.y + NODE_HEIGHT / 2 };
  const end = { x: to.x, y: to.y + NODE_HEIGHT / 2 };
  const bend = Math.max(24, (end.x - start.x) / 2);

  return `M ${start.x} ${start.y} C ${start.x + bend} ${start.y}, ${end.x - bend} ${end.y}, ${end.x} ${end.y}`;
}

/** The arrow's tip sits a few pixels into its box. */
function tipOffset(point: Point): Point {
  return { x: point.x - 4, y: point.y - 3 };
}
