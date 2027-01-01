import type { CompareCell, CompareDimension, ComparePage } from './compare.model';

export const COMPARE_DIMENSION_LABELS: Record<CompareDimension, string> = {
  effort: $localize`:@@featureSpirde-compare-dim-effort:Your own effort`,
  start: $localize`:@@featureSpirde-compare-dim-start:Time to the first server`,
  price: $localize`:@@featureSpirde-compare-dim-price:Price`,
  updates: $localize`:@@featureSpirde-compare-dim-updates:Updates and security`,
  monitoring: $localize`:@@featureSpirde-compare-dim-monitoring:Monitoring`,
  place: $localize`:@@featureSpirde-compare-dim-place:Choice of cloud`,
  visibility: $localize`:@@featureSpirde-compare-dim-visibility:Insight and control`,
  special: $localize`:@@featureSpirde-compare-dim-special:Very individual systems`,
};

/** The question behind each topic. */
export const COMPARE_DIMENSION_QUESTIONS: Record<CompareDimension, string> = {
  effort: $localize`:@@featureSpirde-compare-q-effort:Who does the work after the start?`,
  start: $localize`:@@featureSpirde-compare-q-start:How long until something runs?`,
  price: $localize`:@@featureSpirde-compare-q-price:Do you know beforehand what it costs?`,
  updates: $localize`:@@featureSpirde-compare-q-updates:Who closes security gaps, and when?`,
  monitoring: $localize`:@@featureSpirde-compare-q-monitoring:Do you notice problems early?`,
  place: $localize`:@@featureSpirde-compare-q-place:Can you decide where your servers are?`,
  visibility: $localize`:@@featureSpirde-compare-q-visibility:Can you see and change things yourself?`,
  special: $localize`:@@featureSpirde-compare-q-special:What if your setup is unusual?`,
};

export const SPIRDE_FOCUS = $localize`:@@featureSpirde-compare-focus-spirde:Well-run standard servers at a price you can plan with. The platform does the routine work for all customers alike, in our cloud or in yours, and you see and change everything in one portal.`;

export const SPIRDE_CELLS: Record<CompareDimension, CompareCell> = {
  effort: {
    rating: 'good',
    text: $localize`:@@featureSpirde-compare-spirde-effort:The platform does the routine, you decide`,
  },
  start: { rating: 'good', text: $localize`:@@featureSpirde-compare-spirde-start:Order online, set up automatically` },
  price: {
    rating: 'good',
    text: $localize`:@@featureSpirde-compare-spirde-price:Public prices, little manual work to pay for`,
  },
  updates: {
    rating: 'good',
    text: $localize`:@@featureSpirde-compare-spirde-updates:Automatic updates, scans and firewall, in your plan or as add-ons`,
  },
  monitoring: {
    rating: 'good',
    text: $localize`:@@featureSpirde-compare-spirde-monitoring:Built in for every server, alerts as an add-on`,
  },
  place: {
    rating: 'good',
    text: $localize`:@@featureSpirde-compare-spirde-place:Our cloud or your own account, several providers`,
  },
  visibility: {
    rating: 'good',
    text: $localize`:@@featureSpirde-compare-spirde-visibility:You see and change everything in one portal`,
  },
  special: {
    rating: 'partial',
    text: $localize`:@@featureSpirde-compare-spirde-special:Possible on request, our strength is the standard`,
  },
};

/** The alternatives as categories, not as named competitors. */
export const COMPARE_PAGES: readonly ComparePage[] = [
  {
    slug: 'in-house',
    name: $localize`:@@featureSpirde-compare-in-house-name:In-house operations`,
    title: $localize`:@@featureSpirde-compare-in-house-title:Spirde or running it yourself?`,
    lead: $localize`:@@featureSpirde-compare-in-house-lead:Your own team knows your business best. The question is whether servers are the best use of its time.`,
    metaTitle: $localize`:@@featureSpirde-compare-in-house-meta-title:Managed hosting vs running servers in-house`,
    metaDescription: $localize`:@@featureSpirde-compare-in-house-meta-description:Run servers with your own team or hand them to a managed service provider? Effort, price, security and control compared.`,
    metaKeywords: $localize`:@@featureSpirde-compare-in-house-meta-keywords:in-house IT vs managed services, outsource server management`,
    focus: $localize`:@@featureSpirde-compare-in-house-focus:Knowledge and control inside your own company. Your team knows every system and every special case, and decides everything itself. In return it carries the routine, the on-call duty and the holidays.`,
    strengths: [
      $localize`:@@featureSpirde-compare-in-house-other-1:You already have an operations team with free capacity`,
      $localize`:@@featureSpirde-compare-in-house-other-2:Your systems are part of your product and change every day`,
      $localize`:@@featureSpirde-compare-in-house-other-3:Rules require that nobody outside has access`,
    ],
    spirdeFits: [
      $localize`:@@featureSpirde-compare-in-house-fit-1:Your team should work on your product, not on updates`,
      $localize`:@@featureSpirde-compare-in-house-fit-2:Operations depend on one or two people`,
      $localize`:@@featureSpirde-compare-in-house-fit-3:You want the servers in your own account, but not the routine`,
    ],
    cells: {
      effort: {
        rating: 'weak',
        text: $localize`:@@featureSpirde-compare-in-house-effort:Everything stays with your team`,
      },
      start: {
        rating: 'partial',
        text: $localize`:@@featureSpirde-compare-in-house-start:Quick with experience, slow without`,
      },
      price: {
        rating: 'partial',
        text: $localize`:@@featureSpirde-compare-in-house-price:Server is cheap, working time is not`,
      },
      updates: {
        rating: 'partial',
        text: $localize`:@@featureSpirde-compare-in-house-updates:As good as the time you have for it`,
      },
      monitoring: {
        rating: 'partial',
        text: $localize`:@@featureSpirde-compare-in-house-monitoring:Has to be built and maintained`,
      },
      place: { rating: 'good', text: $localize`:@@featureSpirde-compare-in-house-place:Free choice` },
      visibility: { rating: 'good', text: $localize`:@@featureSpirde-compare-in-house-visibility:Full control` },
      special: {
        rating: 'good',
        text: $localize`:@@featureSpirde-compare-in-house-special:Your team can build anything`,
      },
    },
  },
  {
    slug: 'traditional-msp',
    name: $localize`:@@featureSpirde-compare-traditional-msp-name:Traditional MSP`,
    title: $localize`:@@featureSpirde-compare-traditional-msp-title:Spirde or a traditional MSP?`,
    lead: $localize`:@@featureSpirde-compare-traditional-msp-lead:Both run your servers for you. The difference is how much of the work is done by hand, and how much you see of it.`,
    metaTitle: $localize`:@@featureSpirde-compare-traditional-msp-meta-title:MSP alternative: automated managed hosting`,
    metaDescription: $localize`:@@featureSpirde-compare-traditional-msp-meta-description:Automated managed hosting from Spirde compared with a traditional managed service provider: price, speed, insight and individual support.`,
    metaKeywords: $localize`:@@featureSpirde-compare-traditional-msp-meta-keywords:MSP comparison, affordable MSP alternative, managed service provider price`,
    focus: $localize`:@@featureSpirde-compare-traditional-msp-focus:Individual care by people. Your contact knows your company, looks after unusual systems too and often takes on more than servers. That takes working hours, and they are part of the price.`,
    strengths: [
      $localize`:@@featureSpirde-compare-traditional-msp-other-1:You want a fixed contact who visits you`,
      $localize`:@@featureSpirde-compare-traditional-msp-other-2:You need contracts with guaranteed response times around the clock`,
      $localize`:@@featureSpirde-compare-traditional-msp-other-3:You also hand over workplaces, printers and telephony`,
    ],
    spirdeFits: [
      $localize`:@@featureSpirde-compare-traditional-msp-fit-1:You need well-run servers, not a large service contract`,
      $localize`:@@featureSpirde-compare-traditional-msp-fit-2:You want to see prices before you talk to sales`,
      $localize`:@@featureSpirde-compare-traditional-msp-fit-3:You prefer to click a change yourself instead of opening a ticket`,
    ],
    cells: {
      effort: {
        rating: 'good',
        text: $localize`:@@featureSpirde-compare-traditional-msp-effort:The provider does the work`,
      },
      start: {
        rating: 'partial',
        text: $localize`:@@featureSpirde-compare-traditional-msp-start:Often an offer, a contract and a project first`,
      },
      price: {
        rating: 'weak',
        text: $localize`:@@featureSpirde-compare-traditional-msp-price:Usually on request, manual work is priced in`,
      },
      updates: {
        rating: 'good',
        text: $localize`:@@featureSpirde-compare-traditional-msp-updates:Part of the service, depth depends on the contract`,
      },
      monitoring: {
        rating: 'good',
        text: $localize`:@@featureSpirde-compare-traditional-msp-monitoring:Usually included, often without your own access`,
      },
      place: {
        rating: 'partial',
        text: $localize`:@@featureSpirde-compare-traditional-msp-place:Often the data center of the provider`,
      },
      visibility: {
        rating: 'partial',
        text: $localize`:@@featureSpirde-compare-traditional-msp-visibility:Often through tickets and reports`,
      },
      special: {
        rating: 'good',
        text: $localize`:@@featureSpirde-compare-traditional-msp-special:Individual projects are the strength`,
      },
    },
  },
  {
    slug: 'unmanaged-servers',
    name: $localize`:@@featureSpirde-compare-unmanaged-servers-name:Unmanaged servers`,
    title: $localize`:@@featureSpirde-compare-unmanaged-servers-title:Spirde or an unmanaged server?`,
    lead: $localize`:@@featureSpirde-compare-unmanaged-servers-lead:An unmanaged server costs the least on paper. What it leaves to you is the part that takes time.`,
    metaTitle: $localize`:@@featureSpirde-compare-unmanaged-servers-meta-title:Managed vs unmanaged server: a comparison`,
    metaDescription: $localize`:@@featureSpirde-compare-unmanaged-servers-meta-description:Managed server or unmanaged VPS? What the difference in price buys you: updates, monitoring, security and applications.`,
    metaKeywords: $localize`:@@featureSpirde-compare-unmanaged-servers-meta-keywords:managed vs unmanaged server, managed VPS, root server alternative`,
    focus: $localize`:@@featureSpirde-compare-unmanaged-servers-focus:Computing power for little money. You get a server with full access and can do anything with it. Everything that happens on it afterwards is up to you.`,
    strengths: [
      $localize`:@@featureSpirde-compare-unmanaged-servers-other-1:You know Linux well and enjoy the work`,
      $localize`:@@featureSpirde-compare-unmanaged-servers-other-2:It is a test system that may fail`,
      $localize`:@@featureSpirde-compare-unmanaged-servers-other-3:The lowest price matters more than your time`,
    ],
    spirdeFits: [
      $localize`:@@featureSpirde-compare-unmanaged-servers-fit-1:The server does something important`,
      $localize`:@@featureSpirde-compare-unmanaged-servers-fit-2:You want updates to happen, not to be planned`,
      $localize`:@@featureSpirde-compare-unmanaged-servers-fit-3:You want to keep your provider and add management`,
    ],
    cells: {
      effort: {
        rating: 'weak',
        text: $localize`:@@featureSpirde-compare-unmanaged-servers-effort:You look after everything after the start`,
      },
      start: {
        rating: 'good',
        text: $localize`:@@featureSpirde-compare-unmanaged-servers-start:Server in minutes, setup is up to you`,
      },
      price: {
        rating: 'good',
        text: $localize`:@@featureSpirde-compare-unmanaged-servers-price:Lowest price, your time not included`,
      },
      updates: {
        rating: 'weak',
        text: $localize`:@@featureSpirde-compare-unmanaged-servers-updates:Your responsibility`,
      },
      monitoring: {
        rating: 'partial',
        text: $localize`:@@featureSpirde-compare-unmanaged-servers-monitoring:Basic charts, no view into the system`,
      },
      place: {
        rating: 'partial',
        text: $localize`:@@featureSpirde-compare-unmanaged-servers-place:The locations of one provider`,
      },
      visibility: {
        rating: 'good',
        text: $localize`:@@featureSpirde-compare-unmanaged-servers-visibility:Full control on the command line`,
      },
      special: {
        rating: 'good',
        text: $localize`:@@featureSpirde-compare-unmanaged-servers-special:Anything you can build yourself`,
      },
    },
  },
  {
    slug: 'hyperscaler',
    name: $localize`:@@featureSpirde-compare-hyperscaler-name:Hyperscaler services`,
    title: $localize`:@@featureSpirde-compare-hyperscaler-title:Spirde or managed services of a hyperscaler?`,
    lead: $localize`:@@featureSpirde-compare-hyperscaler-lead:Managed databases and platforms of the large clouds are powerful. They also tie you to one provider and to a bill that is hard to predict. Spirde connects servers at several providers into one multi-cloud network, so you stay free to choose.`,
    metaTitle: $localize`:@@featureSpirde-compare-hyperscaler-meta-title:Hyperscaler alternative: managed servers`,
    metaDescription: $localize`:@@featureSpirde-compare-hyperscaler-meta-description:Managed servers from Spirde compared with the managed services of large cloud providers: cost control, lock-in, effort and scale.`,
    metaKeywords: $localize`:@@featureSpirde-compare-hyperscaler-meta-keywords:hyperscaler alternative, AWS managed services alternative, vendor lock-in`,
    focus: $localize`:@@featureSpirde-compare-hyperscaler-focus:Scale and choice. Hundreds of services cover almost any requirement and grow with extreme load. You put them together, and you need to know them well to keep the bill in check.`,
    strengths: [
      $localize`:@@featureSpirde-compare-hyperscaler-other-1:Your load changes by orders of magnitude`,
      $localize`:@@featureSpirde-compare-hyperscaler-other-2:You build on the special services of one cloud`,
      $localize`:@@featureSpirde-compare-hyperscaler-other-3:You have a team that knows this cloud well`,
    ],
    spirdeFits: [
      $localize`:@@featureSpirde-compare-hyperscaler-fit-1:You want a price you can explain`,
      $localize`:@@featureSpirde-compare-hyperscaler-fit-2:Your software should be able to move`,
      $localize`:@@featureSpirde-compare-hyperscaler-fit-3:You use AWS or Azure, but want managed servers in your account there`,
    ],
    cells: {
      effort: {
        rating: 'partial',
        text: $localize`:@@featureSpirde-compare-hyperscaler-effort:Individual services are managed, their interplay is yours`,
      },
      start: {
        rating: 'partial',
        text: $localize`:@@featureSpirde-compare-hyperscaler-start:Fast, once accounts, rights and networks are set up`,
      },
      price: {
        rating: 'partial',
        text: $localize`:@@featureSpirde-compare-hyperscaler-price:Pay per use with many items`,
      },
      updates: {
        rating: 'good',
        text: $localize`:@@featureSpirde-compare-hyperscaler-updates:Included for the managed services`,
      },
      monitoring: {
        rating: 'good',
        text: $localize`:@@featureSpirde-compare-hyperscaler-monitoring:Extensive, partly at extra cost`,
      },
      place: { rating: 'weak', text: $localize`:@@featureSpirde-compare-hyperscaler-place:Tied to one provider` },
      visibility: {
        rating: 'partial',
        text: $localize`:@@featureSpirde-compare-hyperscaler-visibility:Very powerful, with a steep learning curve`,
      },
      special: {
        rating: 'good',
        text: $localize`:@@featureSpirde-compare-hyperscaler-special:A large range of building blocks`,
      },
    },
  },
];
