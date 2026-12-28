import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type SharedContactPersonBrand = 'forepath' | 'agenstra' | 'decabill' | 'spirde';

/**
 * How the signatures under the quotes sit: `facing` mirrors the first one so both photos meet in the
 * middle (the closing calls to action); `start` puts every photo first, then name and role.
 */
export type SharedContactPersonSignature = 'facing' | 'start';

interface SharedContactPerson {
  id: 'marcel' | 'maya';
  name: string;
  /** Lives in each app's assets. */
  photoUrl: string;
  role: string;
  photoAlt: string;
  /** AI-generated persona: the avatar carries the AI label and the quote says so. */
  virtual: boolean;
  /** Profile for visitors who prefer to reach out directly (icon-only link next to the name). */
  linkedIn?: { url: string; label: string };
  quote: Record<SharedContactPersonBrand, string>;
}

/**
 * The faces of the contact cards on all landing pages, shown side by side in this order. Their quotes
 * read as one story: the founder on working with AI, the virtual team member on what that means for
 * the person writing in.
 */
export const SHARED_CONTACT_PEOPLE: readonly SharedContactPerson[] = [
  {
    id: 'marcel',
    name: 'Marcel Menk',
    photoUrl: 'assets/images/team/marcel-menk.jpg',
    role: $localize`:@@sharedFeatureLandingpageContactPerson-role:Founder and CEO`,
    photoAlt: $localize`:@@sharedFeatureLandingpageContactPerson-photoAlt:Portrait of Marcel Menk`,
    virtual: false,
    linkedIn: {
      url: 'https://www.linkedin.com/in/marcel-menk/',
      label: $localize`:@@sharedFeatureLandingpageContactPerson-linkedInLabel:Marcel Menk on LinkedIn`,
    },
    quote: {
      forepath: $localize`:@@sharedFeatureLandingpageContactPerson-messageForepath:We work with AI every day, because it makes us faster and our results better.`,
      agenstra: $localize`:@@sharedFeatureLandingpageContactPerson-messageAgenstra:We build Agenstra with AI every day, because it makes the product better and lets us ship faster.`,
      decabill: $localize`:@@sharedFeatureLandingpageContactPerson-messageDecabill:We build Decabill with AI every day, because it makes the product better and lets us ship faster.`,
      spirde: $localize`:@@sharedFeatureLandingpageContactPerson-messageSpirde:We run Spirde with automation and AI every day, because it keeps the quality up and your bill down.`,
    },
  },
  {
    id: 'maya',
    name: 'Maya Keller',
    photoUrl: 'assets/images/team/maya-keller.png',
    role: $localize`:@@sharedFeatureLandingpageContactPerson-mayaRole:Virtual Customer Success`,
    photoAlt: $localize`:@@sharedFeatureLandingpageContactPerson-mayaPhotoAlt:AI-generated portrait of Maya Keller, our virtual team member`,
    virtual: true,
    quote: {
      forepath: $localize`:@@sharedFeatureLandingpageContactPerson-mayaMessageForepath:I am part of that, but your message still reaches real people on our team, and a person takes responsibility for every answer.`,
      agenstra: $localize`:@@sharedFeatureLandingpageContactPerson-mayaMessageAgenstra:I am part of that, but your message still reaches real people who know Agenstra, and a person takes responsibility for every answer.`,
      decabill: $localize`:@@sharedFeatureLandingpageContactPerson-mayaMessageDecabill:I am part of that, but your message still reaches real people who know Decabill, and a person takes responsibility for every answer.`,
      spirde: $localize`:@@sharedFeatureLandingpageContactPerson-mayaMessageSpirde:I am part of that, but your message still reaches real people who know Spirde, and a person takes responsibility for every answer.`,
    },
  },
];

/**
 * Faces for the closing call to action: two columns, each a mini quote card on the people behind
 * every answer, signed below. The signatures face each other in the middle (name and role, then the
 * photo on the left; photo, then name and role on the right). Sits between the CTA copy and its
 * buttons (on the brand-coloured CTA box or a dark hero); the cards are a translucent white layer, so
 * they take the tone of either surface.
 */
@Component({
  selector: 'shared-contact-person',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'shared-contact-person' },
  templateUrl: './contact-person.component.html',
  styleUrl: './contact-person.component.scss',
})
export class SharedContactPersonComponent {
  /** Picks the quotes: the product sites name themselves. */
  readonly brand = input.required<SharedContactPersonBrand>();
  /** Signature layout; the default mirrors the first one (see `SharedContactPersonSignature`). */
  readonly signature = input<SharedContactPersonSignature>('facing');

  protected readonly people = SHARED_CONTACT_PEOPLE;
  /** Short mark on the avatar of a virtual persona (the photo's alt text spells it out). */
  protected readonly aiLabel = $localize`:@@sharedFeatureLandingpageContactPerson-aiLabel:AI`;
}
