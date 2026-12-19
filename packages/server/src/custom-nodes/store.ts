import type { DatabaseSync } from 'node:sqlite';
import type { CustomNodeRecord, CustomNodeSpec } from './types.js';

export interface CustomNodeRepository {
  list(): Promise<CustomNodeRecord[]>;
  getById(id: string): Promise<CustomNodeRecord | null>;
  save(spec: CustomNodeSpec, createdAt?: string): Promise<CustomNodeRecord>;
  delete(id: string): Promise<boolean>;
}

interface CustomNodeRow {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  inputs_json: string;
  outputs_json: string;
  parameters_json: string;
  credential_types_json: string;
  code: string;
  timeout_ms: number;
  created_at: string;
  updated_at: string;
}

function rowToRecord(row: CustomNodeRow): CustomNodeRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    category: row.category as CustomNodeRecord['category'],
    icon: row.icon,
    inputs: JSON.parse(row.inputs_json) as CustomNodeRecord['inputs'],
    outputs: JSON.parse(row.outputs_json) as CustomNodeRecord['outputs'],
    parameters: JSON.parse(row.parameters_json) as CustomNodeRecord['parameters'],
    credentialTypes: JSON.parse(row.credential_types_json) as string[],
    code: row.code,
    timeoutMs: row.timeout_ms,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SqliteCustomNodeRepository implements CustomNodeRepository {
  constructor(private readonly db: DatabaseSync) {}

  public async list(): Promise<CustomNodeRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM custom_nodes ORDER BY updated_at DESC')
      .all() as unknown as CustomNodeRow[];
    return rows.map(rowToRecord);
  }

  public async getById(id: string): Promise<CustomNodeRecord | null> {
    const row = this.db.prepare('SELECT * FROM custom_nodes WHERE id = ?').get(id) as unknown as
      CustomNodeRow | undefined;
    return row ? rowToRecord(row) : null;
  }

  public async save(spec: CustomNodeSpec, createdAt?: string): Promise<CustomNodeRecord> {
    const existing = await this.getById(spec.id);
    const now = new Date().toISOString();
    const created = existing?.createdAt ?? createdAt ?? now;

    this.db
      .prepare(
        `INSERT INTO custom_nodes (
          id, name, description, category, icon, inputs_json, outputs_json,
          parameters_json, credential_types_json, code, timeout_ms, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          description = excluded.description,
          category = excluded.category,
          icon = excluded.icon,
          inputs_json = excluded.inputs_json,
          outputs_json = excluded.outputs_json,
          parameters_json = excluded.parameters_json,
          credential_types_json = excluded.credential_types_json,
          code = excluded.code,
          timeout_ms = excluded.timeout_ms,
          updated_at = excluded.updated_at`,
      )
      .run(
        spec.id,
        spec.name,
        spec.description,
        spec.category,
        spec.icon,
        JSON.stringify(spec.inputs),
        JSON.stringify(spec.outputs),
        JSON.stringify(spec.parameters),
        JSON.stringify(spec.credentialTypes),
        spec.code,
        spec.timeoutMs,
        created,
        now,
      );

    return {
      ...spec,
      createdAt: created,
      updatedAt: now,
    };
  }

  public async delete(id: string): Promise<boolean> {
    const res = this.db.prepare('DELETE FROM custom_nodes WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }
}
