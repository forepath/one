import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Snapshot of `WEBHOOK_SENSITIVE_EVENT_TYPES` (shared `util-webhook`) when this migration was written: event types
 * whose payload carries user content or personal data and therefore must not be delivered through `GET` query strings.
 * Hard-coded on purpose (migrations must not depend on application code that keeps changing).
 * Not exported: TypeORM instantiates every export of a migration file as a migration.
 */
const SENSITIVE_WEBHOOK_EVENT_TYPES: readonly string[] = [
  'chat_message.created',
  'message_filter.triggered',
  'egress.blocked',
  'egress.observed',
  'user.created',
  'user.updated',
  'user.deleted',
  'client_user.created',
  'client_user.deleted',
  'ticket.created',
  'ticket.updated',
  'ticket.deleted',
  'ticket.comment.created',
  'deployment_workflow.created',
  'deployment_workflow.updated',
  'deployment_workflow.deleted',
  'deployment_run.created',
  'deployment_run.completed',
  'agent_task.created',
  'agent_task.updated',
  'agent_task.deleted',
  'ticket_automation_run.created',
  'ticket_automation_run.completed',
  'agent.created',
  'agent.updated',
  'agent.deleted',
  'knowledge_node.created',
  'knowledge_node.updated',
  'knowledge_node.deleted',
  'agent.started',
  'agent.stopped',
  'agent.restarted',
  'agent.session_failed',
  'agent.chat_failed',
  'agent.permission_denied',
  'agent.sandbox_creation_failed',
  'egress.guard_failed',
  'chat_session.created',
  'chat_session.updated',
  'chat_session.deleted',
  'attachment.created',
  'attachment.deleted',
  'environment_variable.created',
  'environment_variable.updated',
  'environment_variable.deleted',
  'chat_plan.created',
  'chat_plan.updated',
  'chat_plan.executed',
  'chat_plan.failed',
  'chat_plan.canceled',
  'setting.updated',
  'setting.deleted',
  'client.created',
  'client.updated',
  'client.deleted',
  'client.deprovision_failed',
  'egress.policy_failed',
  'isolation.sandbox_available',
  'isolation.sandbox_unavailable',
  'isolation.sandbox_kvm_available',
  'isolation.sandbox_kvm_unavailable',
  'isolation.microvm_available',
  'isolation.microvm_unavailable',
  'isolation.baseline_failed',
  'agent.isolation_overridden',
  'agent.autonomy_updated',
  'agent_config.updated',
  'agent_config.sync_failed',
];
const DISABLED_REASON =
  'Disabled by migration: GET endpoints cannot receive the subscribed event types (they carry user content). ' +
  'Subscribe to other events or switch the endpoint to POST.';

/**
 * Removes sensitive event types from the subscriptions of existing `GET` webhook endpoints. The sensitive set grew
 * (chat sessions, attachments, environment variables, agent failures, chat plans, settings, ...) and `GET` endpoints
 * subscribed to them would otherwise keep receiving those payloads in query strings (delivery does not re-check the
 * policy) and could no longer be updated (the update validates the subscriptions).
 *
 * An empty subscription list matches no event (dispatch uses `subscribed_events @> [type]`), so an endpoint left with
 * no events cannot turn into an all-events endpoint. It is additionally disabled with a `disabled_reason`, so the admin
 * sees why it stopped receiving events; re-enabling it requires choosing events again (the API requires at least one).
 *
 * `down()` is a no-op: removed subscriptions cannot be restored safely (they are not allowed for `GET` endpoints).
 */
export class RemoveSensitiveEventsFromGetWebhooks1795410000000 implements MigrationInterface {
  name = 'RemoveSensitiveEventsFromGetWebhooks1795410000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('webhook_endpoints'))) {
      return;
    }

    // All SET expressions read the row before the update, so `remaining` is evaluated on the old subscriptions.
    await queryRunner.query(
      `
      UPDATE "webhook_endpoints" AS endpoint
      SET
        "subscribed_events" = COALESCE(remaining.events, '[]'::jsonb),
        "enabled" = CASE WHEN remaining.events IS NULL THEN false ELSE endpoint."enabled" END,
        "disabled_reason" = CASE WHEN remaining.events IS NULL THEN $2 ELSE endpoint."disabled_reason" END
      FROM (
        SELECT
          candidate."id",
          (
            SELECT jsonb_agg(entry.value ORDER BY entry.position)
            FROM jsonb_array_elements_text(candidate."subscribed_events") WITH ORDINALITY AS entry(value, position)
            WHERE NOT (entry.value = ANY($1::text[]))
          ) AS events
        FROM "webhook_endpoints" AS candidate
        WHERE candidate."http_method"::text = 'GET'
          AND candidate."subscribed_events" ?| $1::text[]
      ) AS remaining
      WHERE endpoint."id" = remaining."id"
      `,
      [SENSITIVE_WEBHOOK_EVENT_TYPES, DISABLED_REASON],
    );
  }

  public async down(): Promise<void> {
    // Not reversible: the removed subscriptions are not allowed for GET endpoints.
  }
}
