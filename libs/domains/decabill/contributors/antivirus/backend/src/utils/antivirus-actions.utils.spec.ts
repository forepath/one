import { parseFindingAction, parseQuarantineAction } from './antivirus-actions.utils';

describe('actions for found files', () => {
  it('accept what the routes offer', () => {
    expect(['quarantine', 'delete'].map(parseFindingAction)).toEqual(['quarantine', 'delete']);
    expect(['restore', 'delete'].map(parseQuarantineAction)).toEqual(['restore', 'delete']);
  });

  it('refuse everything else', () => {
    expect(() => parseFindingAction('restore')).toThrow('action must be one of quarantine, delete');
    expect(() => parseQuarantineAction('quarantine')).toThrow('action must be one of restore, delete');
  });
});
