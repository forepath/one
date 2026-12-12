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

type Visibility = 'always' | 'guard' | 'worker';
type Tone = 'primary' | 'success' | 'warning' | 'danger';

interface ArchNode {
  id: string;
  icon: string;
  title: string;
  detail: string;
  /** Scene coordinates (px) of the card's top-left corner; every card is `NODE_HEIGHT` tall. */
  x: number;
  y: number;
  width: number;
  show: Visibility;
  /** Second environment: context only, it stays quiet. */
  muted?: boolean;
}

interface ArchEdge {
  from: string;
  to: string;
  show: Visibility;
  /** Straight line between the cards' top and bottom edges instead of a curve between their sides. */
  vertical?: boolean;
  dashed?: boolean;
}

interface ArchFrame {
  id: string;
  label: string;
  badge: string;
  badgeIcon: string;
  x: number;
  y: number;
  width: number;
  height: number;
  show: Visibility;
  muted?: boolean;
}

/** A dot travelling along one edge during a frame. */
interface Pulse {
  edge: string;
  reverse?: boolean;
  tone?: Tone;
  delayMs?: number;
}

/** Everything that changes over the loop. Each frame only lists what differs from the one before. */
interface FlowState {
  /** Active step: Sign in, Provision, Prompt, Egress, Audit. */
  phase: number;
  bubble: 'none' | 'prompt' | 'reply';
  identity: boolean;
  probe: boolean;
  guard: 'hidden' | 'lockdown' | 'enforcing';
  worker: 'hidden' | 'starting' | 'running';
  filter: boolean;
  allowed: boolean;
  blocked: boolean;
  audit: number;
  pulses: readonly Pulse[];
  durationMs: number;
}

interface Chip {
  text: string;
  icon: string;
  tone: Tone;
  spin?: boolean;
}

const NODE_HEIGHT = 64;
const SCENE_WIDTH = 1200;
const SCENE_HEIGHT = 600;
const PHASES = ['Sign in', 'Provision', 'Prompt', 'Egress', 'Audit'];
const COLUMNS = [
  { label: 'Your team', x: 20 },
  { label: 'Control plane', x: 212 },
  { label: 'Internet', x: 1016 },
];
const FRAMES_LAYOUT: readonly ArchFrame[] = [
  {
    id: 'host',
    label: 'Your host',
    badge: 'Docker',
    badgeIcon: 'bi-hdd-stack',
    x: 420,
    y: 48,
    width: 580,
    height: 520,
    show: 'always',
  },
  {
    id: 'env-api',
    label: 'platform-api',
    badge: 'Sandboxed',
    badgeIcon: 'bi-shield-fill-check',
    x: 632,
    y: 176,
    width: 356,
    height: 200,
    show: 'guard',
  },
  {
    id: 'env-web',
    label: 'web-app',
    badge: 'Standard',
    badgeIcon: 'bi-box',
    x: 632,
    y: 400,
    width: 356,
    height: 148,
    show: 'always',
    muted: true,
  },
];
const NODES: readonly ArchNode[] = [
  {
    id: 'console',
    icon: 'bi-window',
    title: 'Web console',
    detail: 'Chat, files, Git',
    x: 20,
    y: 152,
    width: 164,
    show: 'always',
  },
  {
    id: 'desktop',
    icon: 'bi-display',
    title: 'Desktop app',
    detail: 'Windows, Linux',
    x: 20,
    y: 268,
    width: 164,
    show: 'always',
  },
  {
    id: 'api',
    icon: 'bi-braces',
    title: 'API & tickets',
    detail: 'Tokens, webhooks',
    x: 20,
    y: 384,
    width: 164,
    show: 'always',
  },
  {
    id: 'identity',
    icon: 'bi-person-badge',
    title: 'Identity',
    detail: 'SSO, roles',
    x: 212,
    y: 112,
    width: 184,
    show: 'always',
  },
  {
    id: 'controller',
    icon: 'bi-diagram-3',
    title: 'Agent controller',
    detail: 'Policy, routing',
    x: 212,
    y: 268,
    width: 184,
    show: 'always',
  },
  {
    id: 'audit',
    icon: 'bi-journal-check',
    title: 'Audit log',
    detail: 'PostgreSQL',
    x: 212,
    y: 424,
    width: 184,
    show: 'always',
  },
  {
    id: 'manager',
    icon: 'bi-hdd-network',
    title: 'Agent manager',
    detail: 'Container, probes',
    x: 440,
    y: 268,
    width: 172,
    show: 'always',
  },
  {
    id: 'worker',
    icon: 'bi-robot',
    title: 'Agent worker',
    detail: 'gVisor runtime',
    x: 648,
    y: 268,
    width: 160,
    show: 'worker',
  },
  {
    id: 'guard',
    icon: 'bi-shield-lock',
    title: 'Egress guard',
    detail: 'Squid, dnsmasq',
    x: 820,
    y: 268,
    width: 160,
    show: 'guard',
  },
  {
    id: 'worker-web',
    icon: 'bi-robot',
    title: 'Agent worker',
    detail: 'runc runtime',
    x: 648,
    y: 456,
    width: 160,
    show: 'always',
    muted: true,
  },
  {
    id: 'guard-web',
    icon: 'bi-shield-lock',
    title: 'Egress guard',
    detail: 'Monitor mode',
    x: 820,
    y: 456,
    width: 160,
    show: 'always',
    muted: true,
  },
  {
    id: 'npm',
    icon: 'bi-box-seam',
    title: 'npmjs.org',
    detail: 'Allowlisted',
    x: 1016,
    y: 160,
    width: 168,
    show: 'always',
  },
  {
    id: 'github',
    icon: 'bi-github',
    title: 'github.com',
    detail: 'Allowlisted',
    x: 1016,
    y: 268,
    width: 168,
    show: 'always',
  },
  {
    id: 'paste',
    icon: 'bi-globe2',
    title: 'paste.example',
    detail: 'Not on the list',
    x: 1016,
    y: 376,
    width: 168,
    show: 'always',
  },
];
const EDGES: readonly ArchEdge[] = [
  { from: 'console', to: 'controller', show: 'always' },
  { from: 'desktop', to: 'controller', show: 'always', dashed: true },
  { from: 'api', to: 'controller', show: 'always', dashed: true },
  { from: 'controller', to: 'identity', show: 'always', vertical: true },
  { from: 'controller', to: 'audit', show: 'always', vertical: true },
  { from: 'controller', to: 'manager', show: 'always' },
  { from: 'manager', to: 'worker', show: 'worker' },
  { from: 'worker', to: 'guard', show: 'worker' },
  { from: 'manager', to: 'worker-web', show: 'always', dashed: true },
  { from: 'worker-web', to: 'guard-web', show: 'always', dashed: true },
  { from: 'guard', to: 'npm', show: 'guard' },
  { from: 'guard', to: 'github', show: 'guard' },
  { from: 'guard', to: 'paste', show: 'guard' },
];
const INITIAL: FlowState = {
  phase: 0,
  bubble: 'none',
  identity: false,
  probe: false,
  guard: 'hidden',
  worker: 'hidden',
  filter: false,
  allowed: false,
  blocked: false,
  audit: 0,
  pulses: [],
  durationMs: 1000,
};
/**
 * The loop: a developer signs in through the console (Sign in), the controller asks the host's agent
 * manager for an environment, which probes gVisor, locks the network down behind a new egress guard and
 * starts the worker in the sandbox (Provision). A prompt passes the message filters on its way to the
 * worker, checked by the manager (Prompt), the worker's outbound requests are allowed or blocked by the guard (Egress) and the
 * decisions land in the audit log before the reply comes back (Audit). Then the scene resets. The
 * first frame is the prerendered one.
 */
const FRAMES: readonly FlowState[] = buildFrames([
  { durationMs: 1200 },
  { pulses: [{ edge: 'console-controller' }], durationMs: 1000 },
  { pulses: [{ edge: 'controller-identity' }], durationMs: 900 },
  { identity: true, durationMs: 900 },
  { phase: 1, pulses: [{ edge: 'controller-manager' }], durationMs: 1000 },
  { probe: true, durationMs: 1000 },
  { guard: 'lockdown', durationMs: 1200 },
  { guard: 'enforcing', durationMs: 900 },
  { worker: 'starting', durationMs: 1300 },
  { worker: 'running', durationMs: 900 },
  { phase: 2, bubble: 'prompt', pulses: [{ edge: 'console-controller' }], durationMs: 1200 },
  { pulses: [{ edge: 'controller-manager' }], durationMs: 1000 },
  { filter: true, pulses: [{ edge: 'manager-worker', delayMs: 300 }], durationMs: 1300 },
  {
    phase: 3,
    pulses: [{ edge: 'worker-guard' }, { edge: 'guard-npm', tone: 'success', delayMs: 800 }],
    durationMs: 1700,
  },
  { allowed: true, durationMs: 600 },
  {
    pulses: [{ edge: 'worker-guard' }, { edge: 'guard-paste', tone: 'danger', delayMs: 800 }],
    durationMs: 1700,
  },
  { blocked: true, durationMs: 900 },
  {
    phase: 4,
    pulses: [
      { edge: 'controller-manager', reverse: true },
      { edge: 'controller-audit', delayMs: 800 },
    ],
    durationMs: 1800,
  },
  { audit: 2, durationMs: 800 },
  { bubble: 'reply', pulses: [{ edge: 'console-controller', reverse: true }], durationMs: 1400 },
  { durationMs: 3200 },
]);
/** Shown without animation (reduced motion): the whole round trip, finished. */
const STATIC_FRAME = FRAMES.length - 1;

/**
 * "How it works" scene for Agenstra: every component on one board, from the console through the
 * control plane to a host running a sandboxed agent behind its egress guard. A request travels the
 * whole path, so the scene shows how the parts interact rather than what any one screen looks like.
 */
@Component({
  selector: 'framework-portal-architecture-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SharedAppIllustrationComponent],
  templateUrl: './architecture-illustration.component.html',
  styleUrl: './architecture-illustration.component.scss',
})
export class ArchitectureIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly sceneWidth = SCENE_WIDTH;
  protected readonly sceneHeight = SCENE_HEIGHT;
  protected readonly phases = PHASES;
  protected readonly columns = COLUMNS;
  protected readonly frames = FRAMES_LAYOUT;
  protected readonly nodes = NODES;
  protected readonly edges = EDGES.map((edge) => ({ ...edge, id: `${edge.from}-${edge.to}`, path: edgePath(edge) }));

  private readonly paths = new Map(this.edges.map((edge) => [edge.id, edge.path]));
  private readonly frameIndex = signal(0);

  protected readonly state = computed(() => FRAMES[this.frameIndex()]);

  protected readonly activeEdges = computed(() => new Set(this.state().pulses.map((pulse) => pulse.edge)));

  /** Keyed by frame, so a pulse on the same edge in the next frame is a new element and runs again. */
  protected readonly pulses = computed(() => {
    const frame = this.frameIndex();

    return this.state().pulses.map((pulse, index) => ({
      key: `${frame}-${index}`,
      tone: pulse.tone ?? 'primary',
      reverse: pulse.reverse ?? false,
      delay: `${pulse.delayMs ?? 0}ms`,
      offsetPath: `path('${this.paths.get(pulse.edge) ?? ''}')`,
    }));
  });

  protected readonly chips = computed<Partial<Record<string, Chip>>>(() => {
    const state = this.state();
    const chips: Partial<Record<string, Chip>> = {};

    if (state.identity) {
      chips['identity'] = { text: 'Verified', icon: 'bi-check-circle-fill', tone: 'success' };
    }

    // The controller ships the effective rules; the manager enforces them on every message.
    if (state.filter) {
      chips['manager'] = { text: 'Filters passed', icon: 'bi-funnel-fill', tone: 'success' };
    } else if (state.probe) {
      chips['manager'] = { text: 'gVisor probed', icon: 'bi-check-circle-fill', tone: 'success' };
    }

    if (state.guard === 'lockdown') {
      chips['guard'] = { text: 'Lockdown', icon: 'bi-lock-fill', tone: 'warning' };
    } else if (state.guard === 'enforcing') {
      chips['guard'] = { text: 'Enforcing', icon: 'bi-shield-check', tone: 'success' };
    }

    if (state.worker === 'starting') {
      chips['worker'] = { text: 'Starting', icon: 'bi-arrow-repeat', tone: 'primary', spin: true };
    } else if (state.worker === 'running') {
      chips['worker'] = { text: 'Running', icon: 'bi-circle-fill', tone: 'success' };
    }

    if (state.allowed) {
      chips['npm'] = { text: 'Allowed', icon: 'bi-check-lg', tone: 'success' };
    }

    if (state.blocked) {
      chips['paste'] = { text: 'Blocked', icon: 'bi-x-octagon-fill', tone: 'danger' };
    }

    if (state.audit > 0) {
      chips['audit'] = { text: `+${state.audit} events`, icon: 'bi-plus-circle-fill', tone: 'primary' };
    }

    return chips;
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
      case 'guard':
        return state.guard !== 'hidden';
      case 'worker':
        return state.worker !== 'hidden';
      default:
        return true;
    }
  }
}

/** Fills in every frame from the one before, so the timeline only lists changes. */
function buildFrames(steps: readonly Partial<FlowState>[]): FlowState[] {
  const frames: FlowState[] = [];

  steps.reduce<FlowState>((previous, step) => {
    const frame = { ...previous, pulses: [], durationMs: INITIAL.durationMs, ...step };

    frames.push(frame);

    return frame;
  }, INITIAL);

  return frames;
}

/**
 * Curve from the right edge of one card to the left edge of the next, or a straight line between
 * the facing top and bottom edges of two stacked cards, in scene pixels.
 */
function edgePath(edge: ArchEdge): string {
  const from = NODES.find((node) => node.id === edge.from);
  const to = NODES.find((node) => node.id === edge.to);

  if (!from || !to) {
    return '';
  }

  if (edge.vertical) {
    const x = from.x + from.width / 2;
    const down = to.y > from.y;
    const startY = down ? from.y + NODE_HEIGHT : from.y;
    const endY = down ? to.y : to.y + NODE_HEIGHT;

    return `M ${x} ${startY} L ${x} ${endY}`;
  }

  const start = { x: from.x + from.width, y: from.y + NODE_HEIGHT / 2 };
  const end = { x: to.x, y: to.y + NODE_HEIGHT / 2 };
  const bend = Math.max(24, (end.x - start.x) / 2);

  return `M ${start.x} ${start.y} C ${start.x + bend} ${start.y}, ${end.x - bend} ${end.y}, ${end.x} ${end.y}`;
}
