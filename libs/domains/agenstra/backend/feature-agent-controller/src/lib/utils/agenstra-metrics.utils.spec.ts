const incrementCounter = jest.fn();

jest.mock('@forepath/shared/backend/util-otel/metrics', () => ({ incrementCounter }));

import {
  normaliseDeploymentConclusionLabel,
  normaliseEgressDecisionLabel,
  normaliseEgressKindLabel,
  normaliseEgressRuleLabel,
  normaliseFilterTypeLabel,
  recordAgentTaskRunFinished,
  recordAutomationRunFinished,
  recordDeploymentRunCompleted,
} from './agenstra-metrics.utils';

describe('agenstra metrics utils', () => {
  beforeEach(() => jest.clearAllMocks());

  it('keeps known filter types and maps everything else to other', () => {
    expect(normaliseFilterTypeLabel('message-filters-incoming')).toBe('message-filters-incoming');
    expect(normaliseFilterTypeLabel('unknown')).toBe('unknown');
    expect(normaliseFilterTypeLabel('my-custom-filter')).toBe('other');
    expect(normaliseFilterTypeLabel(undefined)).toBe('other');
  });

  it('normalises egress labels to their allowlists', () => {
    expect(normaliseEgressRuleLabel('deny_host')).toBe('deny_host');
    expect(normaliseEgressRuleLabel(null)).toBe('none');
    expect(normaliseEgressRuleLabel('example.com')).toBe('other');
    expect(normaliseEgressKindLabel('dns')).toBe('dns');
    expect(normaliseEgressKindLabel('smtp')).toBe('other');
    expect(normaliseEgressDecisionLabel('blocked')).toBe('blocked');
    expect(normaliseEgressDecisionLabel('maybe')).toBe('other');
  });

  it('normalises deployment conclusions', () => {
    expect(normaliseDeploymentConclusionLabel('success')).toBe('success');
    expect(normaliseDeploymentConclusionLabel(null)).toBe('none');
    expect(normaliseDeploymentConclusionLabel('weird')).toBe('other');
  });

  it('records run event counters with enum labels only', () => {
    recordDeploymentRunCompleted('failure');
    recordAutomationRunFinished('timed_out');
    recordAgentTaskRunFinished('succeeded');

    expect(incrementCounter).toHaveBeenCalledWith('forepath.agenstra', 'agenstra.deployment_runs.completed', {
      conclusion: 'failure',
    });
    expect(incrementCounter).toHaveBeenCalledWith('forepath.agenstra', 'agenstra.automation_runs.finished', {
      status: 'timed_out',
    });
    expect(incrementCounter).toHaveBeenCalledWith('forepath.agenstra', 'agenstra.task_runs.finished', {
      status: 'succeeded',
    });
  });
});
