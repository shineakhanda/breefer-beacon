const CATEGORY_SLUGS: Record<string, string> = {
  Triggers: 'triggers',
  'HTTP/API': 'http',
  LLM: 'llm',
  'Logic/Flow': 'logic',
  'Data Transform': 'data',
  Utility: 'utility',
  Custom: 'custom',
  Files: 'files',
  Database: 'database',
  Messaging: 'messaging',
};

export const CATEGORY_ORDER = [
  'Triggers',
  'HTTP/API',
  'LLM',
  'Logic/Flow',
  'Data Transform',
  'Utility',
  'Custom',
  'Files',
  'Database',
  'Messaging',
];

export function categorySlug(category: string): string {
  return CATEGORY_SLUGS[category] ?? 'utility';
}

export function nodeTypeLabel(type: string): string {
  return type.startsWith('breefer.') ? type.slice('breefer.'.length) : type;
}
