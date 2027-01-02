import type { Request } from 'express';

import type { SettingsTargetDto } from '../dto/settings-target.dto';

/** The setting that a request means, before the input was checked. Wrong parts count as not given. */
export function readSettingRequest({ params, query }: Pick<Request, 'params' | 'query'>): [string, SettingsTargetDto] {
  const { level, viewTenantId } = query;

  return [
    String(params['settingKey']),
    {
      ...(level === 'global' || level === 'tenant' ? { level } : {}),
      ...(typeof viewTenantId === 'string' && viewTenantId ? { viewTenantId } : {}),
    },
  ];
}
