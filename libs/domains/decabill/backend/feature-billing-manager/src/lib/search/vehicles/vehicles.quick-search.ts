import { type HostQuickSearchSource, ofTenant } from '@forepath/decabill/backend/util-contributor-host';

import { VehicleEntity } from '../../vehicles/entities/vehicle.entity';

export const vehicleQuickSearchSources = (): HostQuickSearchSource[] => [
  {
    type: 'vehicles',
    area: 'admin',
    scopes: ['vehicles:admin'],
    scoped: ofTenant(VehicleEntity, 'vehicle'),
    select: {
      id: 'vehicle.id',
      title: 'vehicle.license_plate',
      subtitle: "CONCAT_WS(' ', vehicle.make, vehicle.model)",
      number: 'vehicle.vehicle_number',
    },
    columns: [
      'vehicle.license_plate',
      "REPLACE(REPLACE(vehicle.license_plate, ' ', ''), '-', '')",
      'vehicle.vehicle_number',
      'vehicle.vin',
      'vehicle.make',
      'vehicle.model',
    ],
    orderBy: 'vehicle.updated_at',
  },
];
