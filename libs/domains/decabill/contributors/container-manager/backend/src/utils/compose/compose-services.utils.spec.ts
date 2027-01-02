import { ComposeDocumentError } from './compose-document-error.utils';
import { editable, ensureMaps, resolved } from './compose-services.utils';
import { ComposeTooComplexError } from './compose-too-complex-error.utils';

describe('compose-services.utils', () => {
  const services = (count: number) =>
    `services: { ${Array.from({ length: count }, (_, index) => `s${index}: { image: x }`).join(', ')} }`;

  it('reads a file with its references', () => {
    expect(resolved('x: &a { image: nginx }\nservices: { web: { <<: *a } }')['services']).toEqual({
      web: { image: 'nginx' },
    });
  });

  it('limits services, their names and their lists', () => {
    expect(() => resolved(services(200))).not.toThrow();
    expect(() => resolved(services(201))).toThrow(ComposeTooComplexError);
    expect(() => resolved(`services: { ${'a'.repeat(300)}: {} }`)).toThrow('A service name is too long');
    expect(() =>
      resolved(`services: { web: { expose: [${Array.from({ length: 1_001 }, () => '1').join(', ')}] } }`),
    ).toThrow('The service web has a list');
  });

  it('only changes files that have settings', () => {
    expect(() => editable('just a text')).toThrow(ComposeDocumentError);
    expect(editable('services: {}').toString()).toContain('services');
  });

  it('creates the missing parts of a path and replaces values that are none', () => {
    const document = editable('services: { web: { deploy: yes } }');

    ensureMaps(document, ['services', 'web', 'deploy', 'resources']);

    expect(document.toJS()).toEqual({ services: { web: { deploy: { resources: {} } } } });
  });
});
