import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createDefaultRegistries } from '../packages/server/dist/bootstrap.js';

const { nodeRegistry } = createDefaultRegistries();
const nodes = nodeRegistry
  .list()
  .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

const lines = [
  '# Node Catalog Reference',
  '',
  '> Generated automatically from registered node metadata via `pnpm docs:catalog`. Do not edit manually.',
  '',
  '| ID | Name | Category | Version | Description |',
  '| --- | --- | --- | --- | --- |',
];

for (const n of nodes) {
  lines.push(`| \`${n.id}\` | ${n.name} | ${n.category} | ${n.version} | ${n.description} |`);
}

lines.push('');

for (const n of nodes) {
  lines.push(`## ${n.name} (\`${n.id}\`)`);
  lines.push('');
  lines.push(`- **Category**: ${n.category}`);
  lines.push(`- **Version**: ${n.version}`);
  lines.push(`- **Description**: ${n.description}`);
  lines.push(
    `- **Inputs**: ${n.inputs.map((i) => `\`${i.name}\` (${i.type})`).join(', ') || 'None (Trigger)'}`,
  );
  lines.push(
    `- **Outputs**: ${n.outputs.map((o) => `\`${o.name}\` (${o.type})`).join(', ') || 'None'}`,
  );
  lines.push('');
  if (n.parameters.length > 0) {
    lines.push('### Parameters');
    lines.push('');
    lines.push('| Name | Label | Type | Required | Default |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const p of n.parameters) {
      const defVal = p.defaultValue !== undefined ? `\`${JSON.stringify(p.defaultValue)}\`` : '—';
      lines.push(
        `| \`${p.name}\` | ${p.label} | \`${p.type}\` | ${p.required ? 'Yes' : 'No'} | ${defVal} |`,
      );
    }
    lines.push('');
  }
}

const outPath = resolve(import.meta.dirname, '../docs/node-catalog.md');
writeFileSync(outPath, `${lines.join('\n')}\n`, 'utf8');
console.log(`Generated ${outPath} with ${nodes.length} nodes.`);
