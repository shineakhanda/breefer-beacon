import type { IconName } from './components/ui/Icon';

export type ViewId =
  | 'overview'
  | 'editor'
  | 'library'
  | 'runs'
  | 'analytics'
  | 'templates'
  | 'providers'
  | 'policy'
  | 'credentials'
  | 'custom'
  | 'mcp'
  | 'admin';

export interface NavItemDefinition {
  id: ViewId;
  icon: IconName;
  labelKey: string;
  subtitleKey: string;
}

export interface NavSectionDefinition {
  titleKey: string;
  items: NavItemDefinition[];
}

export const NAV_SECTIONS: NavSectionDefinition[] = [
  {
    titleKey: 'nav.sectionWorkspace',
    items: [
      {
        id: 'overview',
        icon: 'overview',
        labelKey: 'nav.overview',
        subtitleKey: 'topbar.subtitleOverview',
      },
      {
        id: 'editor',
        icon: 'workflow',
        labelKey: 'nav.editor',
        subtitleKey: 'topbar.subtitleEditor',
      },
      {
        id: 'library',
        icon: 'library',
        labelKey: 'nav.library',
        subtitleKey: 'topbar.subtitleLibrary',
      },
      { id: 'runs', icon: 'history', labelKey: 'nav.runs', subtitleKey: 'topbar.subtitleRuns' },
      {
        id: 'analytics',
        icon: 'analytics',
        labelKey: 'nav.analytics',
        subtitleKey: 'topbar.subtitleAnalytics',
      },
      {
        id: 'templates',
        icon: 'templates',
        labelKey: 'nav.templates',
        subtitleKey: 'topbar.subtitleTemplates',
      },
    ],
  },
  {
    titleKey: 'nav.sectionAi',
    items: [
      {
        id: 'providers',
        icon: 'providers',
        labelKey: 'nav.providers',
        subtitleKey: 'topbar.subtitleProviders',
      },
      {
        id: 'policy',
        icon: 'policy',
        labelKey: 'nav.policy',
        subtitleKey: 'topbar.subtitlePolicy',
      },
      {
        id: 'credentials',
        icon: 'credentials',
        labelKey: 'nav.credentials',
        subtitleKey: 'topbar.subtitleCredentials',
      },
    ],
  },
  {
    titleKey: 'nav.sectionPlatform',
    items: [
      {
        id: 'custom',
        icon: 'custom',
        labelKey: 'nav.custom',
        subtitleKey: 'topbar.subtitleCustom',
      },
      { id: 'mcp', icon: 'mcp', labelKey: 'nav.mcp', subtitleKey: 'topbar.subtitleMcp' },
      { id: 'admin', icon: 'admin', labelKey: 'nav.admin', subtitleKey: 'topbar.subtitleAdmin' },
    ],
  },
];

export const NAV_ITEMS: NavItemDefinition[] = NAV_SECTIONS.flatMap((section) => section.items);

export function findNavItem(view: ViewId): NavItemDefinition {
  return NAV_ITEMS.find((item) => item.id === view) ?? NAV_ITEMS[0]!;
}
