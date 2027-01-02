import { ComposeDocumentError } from './compose-document-error.utils';
import { composeJobFailure, composeJobValue, runComposeJob } from './compose-jobs.utils';
import { ComposeTooComplexError } from './compose-too-complex-error.utils';
import { ComposeTooLargeError } from './compose-too-large-error.utils';
import { TooManyPortsError } from './too-many-ports-error.utils';

describe('compose-jobs.utils', () => {
  it('runs a job by its name', () => {
    expect(composeJobValue(runComposeJob({ name: 'inspect', args: ['services: { web: { image: x } }', []] }))).toEqual(
      expect.objectContaining({ limits: [expect.objectContaining({ service: 'web' })] }),
    );
  });

  it.each([ComposeDocumentError, ComposeTooComplexError, ComposeTooLargeError, TooManyPortsError])(
    'throws the same kind of error on the other side: %p',
    (kind) => {
      const reply = composeJobFailure(new kind('reason'));
      let thrown: unknown;

      try {
        composeJobValue(structuredClone(reply));
      } catch (error) {
        thrown = error;
      }

      expect((thrown as Error).constructor).toBe(kind);
      expect((thrown as Error).message).toBe('reason');
    },
  );

  it('says nothing about errors that are not about the file', () => {
    expect(runComposeJob({ name: 'unknown' as never, args: [] })).toEqual({
      ok: false,
      kind: 'invalid',
      message: 'The compose file cannot be read',
    });
  });
});
