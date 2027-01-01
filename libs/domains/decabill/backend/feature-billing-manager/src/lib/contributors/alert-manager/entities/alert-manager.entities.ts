import { AlertChannelEntity, AlertCounterEntity } from './alert-channel.entity';
import { AlertDeliveryEntity, AlertHostSampleEntity, AlertIncidentEntity } from './alert-incident.entity';
import { AlertPresetAssignmentEntity, AlertPresetEntity } from './alert-preset.entity';
import { AlertRuleEntity } from './alert-rule.entity';

export const ALERT_ENTITIES = [
  AlertChannelEntity,
  AlertPresetEntity,
  AlertPresetAssignmentEntity,
  AlertRuleEntity,
  AlertIncidentEntity,
  AlertDeliveryEntity,
  AlertHostSampleEntity,
  AlertCounterEntity,
];
