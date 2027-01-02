import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const projectsNavigation = (): NavigationPart => ({
  customer: [
    {
      position: 70,
      item: {
        routerLink: ['/projects'],
        activePaths: ['/projects'],
        icon: 'bi-kanban',
        navKey: 'projects',
        title: $localize`:@@featureContainer-projectsTitle:Projects`,
        label: $localize`:@@featureContainer-projects:Projects`,
      },
    },
  ],
  admin: [
    {
      group: 'operations',
      position: 10,
      item: {
        routerLink: ['/administration/projects'],
        activePaths: ['/administration/projects'],
        icon: 'bi-kanban-fill',
        title: $localize`:@@featureContainer-adminProjectsTitle:Projects`,
        label: $localize`:@@featureContainer-adminProjects:Projects`,
      },
    },
  ],
});
