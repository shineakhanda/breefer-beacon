import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AuditLogEntry,
  AuditLogRepository,
  CredentialRecord,
  CredentialRepository,
  EncryptedCredentialEnvelope,
  ExecutionRun,
  PaginatedResult,
  PaginationParams,
  RunFilter,
  RunRepository,
  WorkflowDefinition,
  WorkflowRepository,
  WorkflowVersion,
} from '@breefer/core';

export class SqliteStorage {
  public readonly db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workflows (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        version INTEGER NOT NULL,
        definition_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workflow_versions (
        id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        definition_json TEXT NOT NULL,
        comment TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE CASCADE,
        UNIQUE (workflow_id, version)
      );

      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL,
        workflow_name TEXT NOT NULL,
        workflow_version INTEGER NOT NULL,
        correlation_id TEXT NOT NULL,
        status TEXT NOT NULL,
        mode TEXT NOT NULL,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        duration_ms INTEGER,
        total_tokens INTEGER NOT NULL DEFAULT 0,
        total_cost_usd REAL NOT NULL DEFAULT 0,
        run_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_runs_workflow_started ON runs (workflow_id, started_at DESC);
      CREATE INDEX IF NOT EXISTS idx_runs_status_started ON runs (status, started_at DESC);

      CREATE TABLE IF NOT EXISTS credentials (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        masked_preview_json TEXT NOT NULL,
        encrypted_dek TEXT NOT NULL,
        dek_iv TEXT NOT NULL,
        dek_auth_tag TEXT NOT NULL,
        ciphertext TEXT NOT NULL,
        data_iv TEXT NOT NULL,
        data_auth_tag TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        actor TEXT NOT NULL,
        workflow_id TEXT,
        resource_id TEXT,
        details_json TEXT NOT NULL,
        timestamp TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_logs (timestamp DESC);

      CREATE TABLE IF NOT EXISTS custom_nodes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'Custom',
        icon TEXT NOT NULL DEFAULT 'puzzle',
        inputs_json TEXT NOT NULL,
        outputs_json TEXT NOT NULL,
        parameters_json TEXT NOT NULL,
        credential_types_json TEXT NOT NULL,
        code TEXT NOT NULL,
        timeout_ms INTEGER NOT NULL DEFAULT 2000,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  public close(): void {
    this.db.close();
  }
}

export class SqliteWorkflowRepository implements WorkflowRepository {
  constructor(private readonly db: DatabaseSync) {}

  public async list(params: PaginationParams): Promise<PaginatedResult<WorkflowDefinition>> {
    const countRow = this.db.prepare('SELECT COUNT(*) as total FROM workflows').get() as {
      total: number;
    };
    const rows = this.db
      .prepare('SELECT definition_json FROM workflows ORDER BY updated_at DESC LIMIT ? OFFSET ?')
      .all(params.limit, params.offset) as Array<{ definition_json: string }>;

    return {
      items: rows.map((r) => JSON.parse(r.definition_json) as WorkflowDefinition),
      total: countRow.total,
      limit: params.limit,
      offset: params.offset,
    };
  }

  public async getById(id: string): Promise<WorkflowDefinition | null> {
    const row = this.db.prepare('SELECT definition_json FROM workflows WHERE id = ?').get(id) as
      { definition_json: string } | undefined;
    return row ? (JSON.parse(row.definition_json) as WorkflowDefinition) : null;
  }

  public async save(
    workflow: WorkflowDefinition,
    versionComment = 'Saved workflow',
  ): Promise<WorkflowDefinition> {
    const now = new Date().toISOString();
    const existing = await this.getById(workflow.id);
    const nextVersion = existing ? existing.version + 1 : Math.max(1, workflow.version);

    const saved: WorkflowDefinition = {
      ...workflow,
      version: nextVersion,
      createdAt: existing?.createdAt ?? workflow.createdAt ?? now,
      updatedAt: now,
    };

    const json = JSON.stringify(saved);

    this.db
      .prepare(
        `INSERT INTO workflows (id, name, description, version, definition_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           description = excluded.description,
           version = excluded.version,
           definition_json = excluded.definition_json,
           updated_at = excluded.updated_at`,
      )
      .run(
        saved.id,
        saved.name,
        saved.description,
        saved.version,
        json,
        saved.createdAt,
        saved.updatedAt,
      );

    this.db
      .prepare(
        `INSERT INTO workflow_versions (id, workflow_id, version, definition_json, comment, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(`${saved.id}:v${saved.version}`, saved.id, saved.version, json, versionComment, now);

    return saved;
  }

  public async delete(id: string): Promise<boolean> {
    const res = this.db.prepare('DELETE FROM workflows WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  public async listVersions(
    workflowId: string,
    params: PaginationParams,
  ): Promise<PaginatedResult<WorkflowVersion>> {
    const countRow = this.db
      .prepare('SELECT COUNT(*) as total FROM workflow_versions WHERE workflow_id = ?')
      .get(workflowId) as { total: number };
    const rows = this.db
      .prepare(
        `SELECT id, workflow_id, version, definition_json, comment, created_at
         FROM workflow_versions WHERE workflow_id = ?
         ORDER BY version DESC LIMIT ? OFFSET ?`,
      )
      .all(workflowId, params.limit, params.offset) as Array<{
      id: string;
      workflow_id: string;
      version: number;
      definition_json: string;
      comment: string;
      created_at: string;
    }>;

    return {
      items: rows.map((r) => ({
        id: r.id,
        workflowId: r.workflow_id,
        version: r.version,
        definition: JSON.parse(r.definition_json) as WorkflowDefinition,
        comment: r.comment,
        createdAt: r.created_at,
      })),
      total: countRow.total,
      limit: params.limit,
      offset: params.offset,
    };
  }

  public async getVersion(workflowId: string, version: number): Promise<WorkflowVersion | null> {
    const row = this.db
      .prepare(
        `SELECT id, workflow_id, version, definition_json, comment, created_at
         FROM workflow_versions WHERE workflow_id = ? AND version = ?`,
      )
      .get(workflowId, version) as
      | {
          id: string;
          workflow_id: string;
          version: number;
          definition_json: string;
          comment: string;
          created_at: string;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      workflowId: row.workflow_id,
      version: row.version,
      definition: JSON.parse(row.definition_json) as WorkflowDefinition,
      comment: row.comment,
      createdAt: row.created_at,
    };
  }
}

export class SqliteRunRepository implements RunRepository {
  constructor(private readonly db: DatabaseSync) {}

  public async list(filter: RunFilter): Promise<PaginatedResult<ExecutionRun>> {
    const conditions: string[] = [];
    const args: Array<string | number> = [];

    if (filter.workflowId) {
      conditions.push('workflow_id = ?');
      args.push(filter.workflowId);
    }
    if (filter.status) {
      conditions.push('status = ?');
      args.push(filter.status);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRow = this.db
      .prepare(`SELECT COUNT(*) as total FROM runs ${where}`)
      .get(...args) as { total: number };
    const rows = this.db
      .prepare(`SELECT run_json FROM runs ${where} ORDER BY started_at DESC LIMIT ? OFFSET ?`)
      .all(...args, filter.limit, filter.offset) as Array<{ run_json: string }>;

    return {
      items: rows.map((r) => JSON.parse(r.run_json) as ExecutionRun),
      total: countRow.total,
      limit: filter.limit,
      offset: filter.offset,
    };
  }

  public async getById(runId: string): Promise<ExecutionRun | null> {
    const row = this.db.prepare('SELECT run_json FROM runs WHERE id = ?').get(runId) as
      { run_json: string } | undefined;
    return row ? (JSON.parse(row.run_json) as ExecutionRun) : null;
  }

  public async save(run: ExecutionRun): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO runs (
          id, workflow_id, workflow_name, workflow_version, correlation_id,
          status, mode, started_at, finished_at, duration_ms,
          total_tokens, total_cost_usd, run_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          finished_at = excluded.finished_at,
          duration_ms = excluded.duration_ms,
          total_tokens = excluded.total_tokens,
          total_cost_usd = excluded.total_cost_usd,
          run_json = excluded.run_json`,
      )
      .run(
        run.id,
        run.workflowId,
        run.workflowName,
        run.workflowVersion,
        run.correlationId,
        run.status,
        run.mode,
        run.startedAt,
        run.finishedAt ?? null,
        run.durationMs ?? null,
        run.totalTokens,
        run.totalCostUsd,
        JSON.stringify(run),
      );
  }
}

export class SqliteCredentialRepository implements CredentialRepository {
  constructor(private readonly db: DatabaseSync) {}

  public async list(params: PaginationParams): Promise<PaginatedResult<CredentialRecord>> {
    const countRow = this.db.prepare('SELECT COUNT(*) as total FROM credentials').get() as {
      total: number;
    };
    const rows = this.db
      .prepare(
        `SELECT id, name, type, masked_preview_json, created_at, updated_at
         FROM credentials ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
      )
      .all(params.limit, params.offset) as Array<{
      id: string;
      name: string;
      type: string;
      masked_preview_json: string;
      created_at: string;
      updated_at: string;
    }>;

    return {
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        type: r.type,
        maskedPreview: JSON.parse(r.masked_preview_json) as Record<string, string>,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
      total: countRow.total,
      limit: params.limit,
      offset: params.offset,
    };
  }

  public async getEnvelopeById(id: string): Promise<EncryptedCredentialEnvelope | null> {
    const row = this.db.prepare('SELECT * FROM credentials WHERE id = ?').get(id) as
      | {
          id: string;
          name: string;
          type: string;
          masked_preview_json: string;
          encrypted_dek: string;
          dek_iv: string;
          dek_auth_tag: string;
          ciphertext: string;
          data_iv: string;
          data_auth_tag: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      type: row.type,
      maskedPreview: JSON.parse(row.masked_preview_json) as Record<string, string>,
      encryptedDek: row.encrypted_dek,
      dekIv: row.dek_iv,
      dekAuthTag: row.dek_auth_tag,
      ciphertext: row.ciphertext,
      dataIv: row.data_iv,
      dataAuthTag: row.data_auth_tag,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  public async saveEnvelope(envelope: EncryptedCredentialEnvelope): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO credentials (
          id, name, type, masked_preview_json, encrypted_dek, dek_iv, dek_auth_tag,
          ciphertext, data_iv, data_auth_tag, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          type = excluded.type,
          masked_preview_json = excluded.masked_preview_json,
          encrypted_dek = excluded.encrypted_dek,
          dek_iv = excluded.dek_iv,
          dek_auth_tag = excluded.dek_auth_tag,
          ciphertext = excluded.ciphertext,
          data_iv = excluded.data_iv,
          data_auth_tag = excluded.data_auth_tag,
          updated_at = excluded.updated_at`,
      )
      .run(
        envelope.id,
        envelope.name,
        envelope.type,
        JSON.stringify(envelope.maskedPreview),
        envelope.encryptedDek,
        envelope.dekIv,
        envelope.dekAuthTag,
        envelope.ciphertext,
        envelope.dataIv,
        envelope.dataAuthTag,
        envelope.createdAt,
        envelope.updatedAt,
      );
  }

  public async delete(id: string): Promise<boolean> {
    const res = this.db.prepare('DELETE FROM credentials WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }
}

export class SqliteAuditLogRepository implements AuditLogRepository {
  constructor(private readonly db: DatabaseSync) {}

  public async append(entry: AuditLogEntry): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO audit_logs (id, event_type, actor, workflow_id, resource_id, details_json, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.id,
        entry.eventType,
        entry.actor,
        entry.workflowId ?? null,
        entry.resourceId ?? null,
        JSON.stringify(entry.details),
        entry.timestamp,
      );
  }

  public async list(params: PaginationParams): Promise<PaginatedResult<AuditLogEntry>> {
    const countRow = this.db.prepare('SELECT COUNT(*) as total FROM audit_logs').get() as {
      total: number;
    };
    const rows = this.db
      .prepare('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT ? OFFSET ?')
      .all(params.limit, params.offset) as Array<{
      id: string;
      event_type: AuditLogEntry['eventType'];
      actor: string;
      workflow_id: string | null;
      resource_id: string | null;
      details_json: string;
      timestamp: string;
    }>;

    return {
      items: rows.map((r) => ({
        id: r.id,
        eventType: r.event_type,
        actor: r.actor,
        ...(r.workflow_id ? { workflowId: r.workflow_id } : {}),
        ...(r.resource_id ? { resourceId: r.resource_id } : {}),
        details: JSON.parse(r.details_json) as Record<string, unknown>,
        timestamp: r.timestamp,
      })),
      total: countRow.total,
      limit: params.limit,
      offset: params.offset,
    };
  }
}
