import { ComposeDocumentError } from './compose-document-error.utils';
import { parseEnvFile } from './env-file.utils';

describe('env-file.utils', () => {
  it('reads the variables', () => {
    expect(parseEnvFile('# c\nA=1\nB="x\\ny"\n')).toEqual([
      ['A', '1'],
      ['B', 'x\ny'],
    ]);
  });

  it.each(['1A=2', 'PATH=/x', 'DOCKER_HOST=x', '_dcb_file=x'])('reports %s like a broken compose file', (text) => {
    expect(() => parseEnvFile(text)).toThrow(ComposeDocumentError);
  });
});
