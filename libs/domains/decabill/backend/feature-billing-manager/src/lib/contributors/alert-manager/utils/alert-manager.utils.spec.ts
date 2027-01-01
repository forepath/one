import type { AlertMetricCondition } from '../../../metrics/alert-rules.types';
import type { MetricChart, ServiceMetricsSource } from '../../../metrics/service-metrics.types';

import {
  channelAddressLabel,
  createSigningSecret,
  normalizeChannelEmail,
  normalizeChannelTarget,
  normalizeChannelUrl,
} from './alert-channel.utils';
import {
  normalizeAlertCondition,
  normalizeAlertDataset,
  normalizeDeclaredRule,
  rangeForWindow,
  sameCondition,
  signalUnit,
} from './alert-condition.utils';
import { chartPoints, orderedSignalSources, ratioPoints, resolveSignal, signalPoints } from './alert-data.utils';
import { ALERT_DEFAULT_RULES } from './alert-default-rules.utils';
import { ALERT_HOST_METRICS_SCRIPT, parseHostMetrics, withAverageCpu } from './alert-host-script.utils';
import { alertMessageText, alertRequestBody, formatAlertValue, type AlertMessage } from './alert-message.utils';
import { aggregatePoints, compareAlertValue, nextAlertState } from './alert-state.utils';

const NOW = new Date('2026-12-31T12:00:00Z');
const condition: AlertMetricCondition = {
  type: 'metric',
  dataset: { kind: 'signal', signal: 'cpu_percent' },
  aggregation: 'avg',
  windowMinutes: 15,
  comparator: 'gt',
  threshold: 90,
  recoveryThreshold: 80,
  forMinutes: 10,
  noData: 'ignore',
};

describe('alert conditions', () => {
  it('keeps known fields only', () => {
    expect(normalizeAlertCondition({ ...condition, dataset: { ...condition.dataset, extra: 1 }, extra: 1 })).toEqual(
      condition,
    );
  });

  it.each([
    ['no object', null],
    ['unknown type', { type: 'x' }],
    ['a notice from outside', { type: 'notice', code: 'antivirus.daemon_inactive' }],
    ['unknown signal', { ...condition, dataset: { kind: 'signal', signal: 'x' } }],
    ['unknown dataset', { ...condition, dataset: { kind: 'x' } }],
    ['missing dataset', { ...condition, dataset: undefined }],
    ['threshold as text', { ...condition, threshold: '90' }],
    ['endless threshold', { ...condition, threshold: Infinity }],
    ['too short window', { ...condition, windowMinutes: 1 }],
    ['fractional duration', { ...condition, forMinutes: 1.5 }],
    ['recovery above an upper threshold', { ...condition, recoveryThreshold: 95 }],
    ['recovery below a lower threshold', { ...condition, comparator: 'lt', recoveryThreshold: 80 }],
    ['control characters', { ...condition, dataset: { kind: 'module', moduleKey: 'x', datasetKey: 'a\nb' } }],
    [
      'object keys',
      { ...condition, dataset: { kind: 'chart', sourceKey: '__proto__', chartKey: 'a', seriesKey: 'b' } },
    ],
  ])('refuses %s', (_name, raw) => {
    expect(() => normalizeAlertCondition(raw)).toThrow();
  });

  it('reads every kind of dataset', () => {
    for (const ref of [
      { kind: 'chart', sourceKey: 'hetzner', chartKey: 'cpu', seriesKey: 'cpu' },
      { kind: 'module', moduleKey: 'container-manager', datasetKey: 'web/1:memory' },
      { kind: 'meter', meterKey: 'traffic', measure: 'included_percent' },
    ]) {
      expect(normalizeAlertDataset(ref)).toEqual(ref);
    }

    expect(signalUnit({ kind: 'meter', meterKey: 'traffic', measure: 'included_percent' })).toBe('percent');
    expect(signalUnit({ kind: 'meter', meterKey: 'traffic', measure: 'value' })).toBeNull();
  });

  it('drops unusable declarations of modules', () => {
    const rule = { key: 'x', name: { en: 'A', de: 'B' }, severity: 'info', condition } as const;

    expect(normalizeDeclaredRule(rule)).toMatchObject({ key: 'x', condition });
    expect(normalizeDeclaredRule({ ...rule, condition: { type: 'notice', code: 'a.b' } })).not.toBeNull();
    expect(normalizeDeclaredRule({ ...rule, key: 'Not valid' })).toBeNull();
    expect(normalizeDeclaredRule({ ...rule, name: undefined as never })).toBeNull();
    expect(normalizeDeclaredRule({ ...rule, condition: { ...condition, threshold: NaN } })).toBeNull();
    expect(ALERT_DEFAULT_RULES.every((entry) => normalizeDeclaredRule(entry) !== null)).toBe(true);
  });

  it('compares conditions regardless of the key order', () => {
    expect(sameCondition(condition, Object.fromEntries(Object.entries(condition).reverse()) as never)).toBe(true);
    expect(sameCondition(condition, { ...condition, threshold: 91 })).toBe(false);
  });

  it('asks for a range that covers the window', () => {
    expect([5, 55, 56, 1380, 1381].map(rangeForWindow)).toEqual(['1h', '1h', '24h', '24h', '7d']);
  });
});

describe('alert state', () => {
  const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

  it('waits for the duration, fires once and ends at the recovery value', () => {
    const pending = nextAlertState({ state: 'ok', pendingSince: null }, condition, 95, at(0));

    expect(pending).toEqual({ state: 'pending', pendingSince: at(0), transition: null });
    expect(nextAlertState(pending, condition, 95, at(9))).toMatchObject({ state: 'pending', pendingSince: at(0) });
    expect(nextAlertState(pending, condition, 85, at(9))).toMatchObject({ state: 'ok', transition: null });

    const firing = nextAlertState(pending, condition, 95, at(10));

    expect(firing).toMatchObject({ state: 'firing', transition: 'fire' });
    expect(nextAlertState(firing, condition, 85, at(11))).toMatchObject({ state: 'firing', transition: null });
    expect(nextAlertState(firing, condition, 80, at(12))).toMatchObject({ state: 'ok', transition: 'resolve' });
  });

  it('fires at once without a duration', () => {
    expect(
      nextAlertState({ state: 'ok', pendingSince: null }, { ...condition, forMinutes: 0 }, 91, NOW).transition,
    ).toBe('fire');
  });

  it('keeps the state without data unless the rule asks for an alert', () => {
    const ok = { state: 'ok', pendingSince: null } as const;

    expect(nextAlertState(ok, condition, null, NOW)).toMatchObject({ state: 'ok', transition: null });
    expect(nextAlertState({ ...ok, state: 'firing' }, condition, null, NOW).state).toBe('firing');
    expect(nextAlertState(ok, { ...condition, noData: 'alert', forMinutes: 0 }, null, NOW).transition).toBe('fire');
  });

  it('compares and aggregates', () => {
    expect((['gt', 'gte', 'lt', 'lte'] as const).map((entry) => compareAlertValue(1, entry, 1))).toEqual([
      false,
      true,
      false,
      true,
    ]);

    const points: Array<[number, number]> = [
      [1, 1],
      [2, 5],
      [3, 3],
    ];

    expect((['avg', 'max', 'min', 'last'] as const).map((entry) => aggregatePoints(points, entry))).toEqual([
      3, 5, 1, 3,
    ]);
    expect(aggregatePoints([], 'avg')).toBeNull();
  });
});

describe('alert data', () => {
  const t = NOW.getTime();
  const chart = (key: string, unit: string, series: Record<string, Array<[number, number]>>): MetricChart =>
    ({
      key,
      title: key,
      unit,
      series: Object.entries(series).map(([entry, points]) => ({ key: entry, label: entry, points })),
    }) as MetricChart;
  const source = (sourceType: string, sourceKey: string, charts: MetricChart[]): ServiceMetricsSource =>
    ({ sourceType, sourceKey, title: sourceKey, status: 'ok', charts }) as ServiceMetricsSource;

  it('finds signals under the keys of every source', () => {
    expect(signalPoints([chart('cpu', 'percent', { cpu: [[t, 1]] })], 'cpu_percent')).toEqual([[t, 1]]);
    expect(signalPoints([chart('network-bandwidth', 'bytes_per_second', { in: [[t, 2]] })], 'network_in')).toEqual([
      [t, 2],
    ]);
    expect(
      signalPoints([chart('memory', 'bytes', { used: [[t, 50]], total: [[t - 1, 200]] })], 'memory_percent'),
    ).toEqual([[t, 25]]);
    expect(signalPoints([chart('cpu', 'count', { cpu: [[t, 1]] })], 'cpu_percent')).toBeNull();
  });

  it('uses the total that applied at the time', () => {
    const used: Array<[number, number]> = [
      [1, 5],
      [3, 5],
    ];
    const total: Array<[number, number]> = [
      [0, 10],
      [2, 20],
    ];

    expect(ratioPoints(used, total)).toEqual([
      [1, 50],
      [3, 25],
    ]);
    expect(ratioPoints([[1, 5]], [[0, 0]])).toEqual([]);
  });

  it('prefers the node agent, then own samples, then the provider, and only sources with recent values', () => {
    const cpu = (value: number, minutesAgo: number) =>
      chart('cpu', 'percent', { usage: [[t - minutesAgo * 60_000, value]] });
    const agent = source('node-agent', 'node-agent', [cpu(1, 2)]);
    const staleAgent = source('node-agent', 'node-agent', [cpu(1, 60)]);
    const own = source('addon', 'alert-manager', [cpu(2, 4)]);
    const provider = source('provider', 'hetzner', [cpu(3, 4)]);
    const foreign = source('addon', 'other', [cpu(4, 1)]);

    expect(orderedSignalSources([provider, foreign, own, agent])).toEqual([agent, own, provider]);
    expect(resolveSignal([provider, own, agent], 'cpu_percent', NOW, 5)?.[0]?.[1]).toBe(1);
    expect(resolveSignal([provider, own, staleAgent], 'cpu_percent', NOW, 5)?.[0]?.[1]).toBe(2);
    expect(resolveSignal([foreign], 'cpu_percent', NOW, 5)).toBeNull();
  });

  it('reads one series of a chart', () => {
    const sources = [source('provider', 'hetzner', [chart('disk', 'ops_per_second', { read: [[t, 7]] })])];

    expect(chartPoints(sources, { sourceKey: 'hetzner', chartKey: 'disk', seriesKey: 'read' }, NOW, 5)).toEqual({
      points: [[t, 7]],
      unit: 'ops_per_second',
    });
    expect(chartPoints(sources, { sourceKey: 'hetzner', chartKey: 'disk', seriesKey: 'x' }, NOW, 5)).toBeNull();
  });
});

describe('server metrics script', () => {
  it('reads the output and ignores everything else', () => {
    const metrics = parseHostMetrics(
      'motd\ncpu=99\nDECABILL_HOST_METRICS\ncpu=12.50\nload1=0.5\nmemory_used=50\nmemory_total=100\nevil=1\nload5=abc\n',
      NOW,
    );

    expect(metrics).toEqual({
      at: NOW.getTime(),
      cpuPercent: 12.5,
      load1: 0.5,
      memoryUsedBytes: 50,
      memoryTotalBytes: 100,
    });
    expect(parseHostMetrics('cpu=1', NOW)).toBeNull();
    expect(parseHostMetrics('DECABILL_HOST_METRICS\ncpu=101\n', NOW)).toBeNull();
  });

  it('averages the CPU usage between two readings', () => {
    const at = NOW.getTime();
    const current = { at, cpuPercent: 0, cpuTicks: 61_000, cpuIdleTicks: 26_000 };

    expect(withAverageCpu(current, { at, cpuTicks: 1_000, cpuIdleTicks: 500 }).cpuPercent).toBe(57.5);
    // First reading, and a server that restarted in between.
    expect(withAverageCpu(current, undefined).cpuPercent).toBe(0);
    expect(withAverageCpu(current, { at, cpuTicks: 90_000, cpuIdleTicks: 20_000 }).cpuPercent).toBe(0);
  });

  it('installs and changes nothing on the server', () => {
    expect(ALERT_HOST_METRICS_SCRIPT).not.toMatch(/(^|\s)(rm|mv|cp|tee|install|curl|wget|apt|dnf)\s/m);
    expect(ALERT_HOST_METRICS_SCRIPT).not.toContain('>>');
  });
});

describe('channel addresses', () => {
  it('checks emails and URLs', () => {
    expect(normalizeChannelEmail(' Ops@Example.com ')).toBe('ops@example.com');
    expect(normalizeChannelEmail('ops@Exam\u00adple.com.')).toBe('ops@example.com');
    expect(normalizeChannelEmail('ops@bücher.example')).toBe('ops@xn--bcher-kva.example');
    expect(normalizeChannelUrl('https://example.com/a?b=c')).toBe('https://example.com/a?b=c');

    for (const email of [
      '',
      'a',
      'a@b',
      'a@b.c,d@e.f',
      'a@b.c\nBcc: x@y.z',
      'a@.',
      'a@exa mple.com',
      'a@b.c@d.e',
      undefined,
    ]) {
      expect(() => normalizeChannelEmail(email)).toThrow();
    }

    for (const url of ['', 'http://example.com', 'https://u:p@example.com', 'ftp://example.com', 'example.com']) {
      expect(() => normalizeChannelUrl(url)).toThrow();
    }
  });

  it('keeps the stored address and secret when nothing new is given', () => {
    const stored = { url: 'https://example.com/a', signingSecret: 'whsec_x' };

    expect(normalizeChannelTarget('webhook', {}, stored)).toEqual(stored);
    expect(normalizeChannelTarget('webhook', { url: 'https://example.com/b' }, stored).signingSecret).toBe('whsec_x');
    expect(normalizeChannelTarget('slack', { url: 'https://hooks.slack.com/x' })).toEqual({
      url: 'https://hooks.slack.com/x',
    });
    expect(createSigningSecret()).not.toBe(createSigningSecret());
  });

  it('shows only the host of a URL', () => {
    const label = channelAddressLabel('slack', { url: 'https://hooks.slack.com/services/T0/B0/token?x=1' }, null);

    expect(label).toBe('https://hooks.slack.com/…');
    expect(channelAddressLabel('login_email', {}, 'me@example.com')).toBe('me@example.com');
    expect(channelAddressLabel('email', { email: 'a@b.c' }, null)).toBe('a@b.c');
  });
});

describe('messages', () => {
  const message: AlertMessage = {
    kind: 'triggered',
    incidentId: 'incident',
    ruleName: 'High CPU',
    ruleNameDe: 'Hohe CPU',
    severity: 'danger',
    serviceName: '<!channel> @everyone *web*',
    subscriptionId: 'sub',
    itemId: 'item',
    value: 95.25,
    threshold: 90,
    unit: 'percent',
    startedAt: NOW,
    resolvedAt: null,
  };

  it('formats values with their unit', () => {
    expect(formatAlertValue(95.25, 'percent', 'de')).toBe('95,3 %');
    expect(formatAlertValue(1.5 * 1024 ** 2, 'bytes_per_second', 'en')).toBe('1.5 MB/s');
    expect(formatAlertValue(3, 'GB', 'en')).toBe('3 GB');
    expect(formatAlertValue(0.25, 'load', 'en')).toBe('0.25');
    expect(formatAlertValue(null, 'percent', 'en')).toBeNull();
  });

  it('uses the language of the customer', () => {
    expect(alertMessageText(message, 'de').title).toContain('Alarm: Hohe CPU');
    expect(alertMessageText(message, 'en').title).toContain('Alert: High CPU');
    expect(alertMessageText({ ...message, kind: 'resolved', resolvedAt: NOW }, 'en').facts.at(-1)?.label).toBe('Until');
  });

  it('says what the add-on says about its notice', () => {
    const reason = (text: AlertMessage['message'], language: 'en' | 'de') =>
      alertMessageText({ ...message, message: text }, language).facts.find(({ label }) =>
        ['Reason', 'Grund'].includes(label),
      );

    expect(reason({ en: 'No manager answers.', de: 'Kein Manager antwortet.' }, 'de')).toEqual({
      label: 'Grund',
      value: 'Kein Manager antwortet.',
    });
    expect(reason({ en: 'No manager answers.' }, 'de')?.value).toBe('No manager answers.');
    expect(reason(undefined, 'en')).toBeUndefined();
  });

  it('never lets a name mention people or format the message', () => {
    const slack = JSON.stringify(alertRequestBody('slack', message, 'en'));
    const discord = alertRequestBody('discord', message, 'en');

    expect(slack).not.toContain('<!channel>');
    expect(slack).toContain('&lt;!channel&gt;');
    expect(discord['allowed_mentions']).toEqual({ parse: [] });
    expect(JSON.stringify(discord)).toContain('\\\\*web\\\\*');
    expect(JSON.stringify(alertRequestBody('teams', message, 'en'))).toContain('\\\\*web\\\\*');
  });

  it('sends structured data to webhooks', () => {
    expect(alertRequestBody('webhook', message, 'de')).toMatchObject({
      type: 'alert.triggered',
      alert: { id: 'incident', name: 'High CPU', value: 95.25, threshold: 90 },
      service: { subscriptionId: 'sub', itemId: 'item' },
    });
    expect(alertRequestBody('webhook', { ...message, kind: 'test' }, 'de')).toMatchObject({
      type: 'alert.test',
      alert: null,
      service: null,
    });
  });
});
