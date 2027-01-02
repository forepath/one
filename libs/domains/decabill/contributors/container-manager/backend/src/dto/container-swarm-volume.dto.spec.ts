import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { SwarmVolumeDecisionDto, SwarmVolumeMoveDto } from './container-swarm-volume.dto';

describe('requests for volumes of swarms', () => {
  it('validates decisions and moves', () => {
    const errors = (type: new () => object, body: object) =>
      validateSync(plainToInstance(type, body)).map((error) => error.property);
    const itemId = '7c1e7c52-6f0a-4b52-9a51-0f8a3c1f8a01';
    const question = { state: 'missing', reason: 'folder_empty', itemIds: [itemId] };

    expect(errors(SwarmVolumeDecisionDto, { action: 'delete', question })).toEqual(['action']);
    // Without what was shown an answer could hit something else.
    expect(errors(SwarmVolumeDecisionDto, { action: 'start_empty' })).toEqual(['question']);
    expect(
      errors(SwarmVolumeDecisionDto, { action: 'start_empty', question: { ...question, itemIds: ['x'] } }),
    ).toEqual(['question']);
    expect(errors(SwarmVolumeDecisionDto, { action: 'start_empty', question })).toEqual([]);
    expect(errors(SwarmVolumeMoveDto, { itemId, data: 'restored', serverOff: 'yes' })).toEqual(['serverOff']);
  });
});
