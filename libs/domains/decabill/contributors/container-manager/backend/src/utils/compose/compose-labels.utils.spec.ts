import { setsOwnershipLabel } from './compose-labels.utils';

describe('compose-labels.utils', () => {
  it('detects reserved ownership labels, also escaped or interpolated', () => {
    expect(setsOwnershipLabel('services:\n  app:\n    image: nginx\n    labels:\n      io.decabill.owner: x\n')).toBe(
      true,
    );
    expect(
      setsOwnershipLabel('services:\n  app:\n    image: nginx\n    labels:\n      "io.decabill\\x2eowner": x\n'),
    ).toBe(true);
    expect(setsOwnershipLabel('services:\n  app:\n    image: nginx\n    labels:\n      - "${A}${B}=x"\n')).toBe(true);
    expect(setsOwnershipLabel('networks:\n  n:\n    labels:\n      "io.decabill\\x2eowner-ref": x\n')).toBe(true);
    expect(setsOwnershipLabel('services:\n  app:\n    image: nginx\n    labels:\n      com.example.team: web\n')).toBe(
      false,
    );
  });
});
