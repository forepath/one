import { containerActionQuestion, removeQuestion } from './container-confirmations.labels';

describe('questions before an action', () => {
  it('say what happens to a container', () => {
    expect(containerActionQuestion('stop', 'web')).toMatchObject({
      title: 'Stop container',
      confirmLabel: 'Stop',
      danger: true,
    });
    expect(containerActionQuestion('restart', 'web')).toMatchObject({
      message: 'Restart web? It is briefly unavailable.',
      danger: false,
    });
  });

  it('warn about the data of a volume', () => {
    expect(removeQuestion('volume', 'data').message).toBe(
      'Remove the volume data? Its data is deleted and cannot be restored.',
    );
    expect(removeQuestion('image', 'nginx')).toMatchObject({
      title: 'Remove image',
      message: 'Remove nginx from the host?',
      confirmLabel: 'Remove',
      danger: true,
    });
  });
});
