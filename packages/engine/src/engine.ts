import { randomUUID } from 'node:crypto';
import type {
  AuditLogRepository,
  ExecutionMode,
  ExecutionRun,
  Logger,
  NodeExecutionRecord,
  PolicyRepository,
  RunRepository,
  SecretStore,
  TokenUsage,
  WorkflowDefinition,
  WorkflowNode,
} from '@breefer/core';
import { BeaconError, DEFAULT_RETRY_POLICY, redactSecrets, toBeaconError } from '@breefer/core';
import type { NodeRegistry, ProviderRegistry } from '@breefer/sdk';
import { validateNodeParameters } from '@breefer/sdk';
import { analyzeWorkflowGraph, collectDownstreamNodes } from './graph.js';
import type { EngineTracer, MetricsCollector } from './observability.js';
import { noopTracer } from './observability.js';
import { evaluateModelPolicy } from './policy.js';

export type ExecutionEvent =
  | { type: 'run:started'; runId: string; workflowId: string; correlationId: string }
  | { type: 'node:started'; runId: string; nodeId: string; nodeName: string; attempt: number }
  | { type: 'node:progress'; runId: string; nodeId: string; percent: number; message?: string }
  | { type: 'node:stream'; runId: string; nodeId: string; delta: string; done: boolean }
  | { type: 'node:completed'; runId: string; nodeId: string; durationMs: number; output: unknown }
  | { type: 'node:failed'; runId: string; nodeId: string; error: string; fixHint: string }
  | { type: 'run:completed'; run: ExecutionRun };

export interface ExecuteWorkflowOptions {
  runId?: string;
  correlationId?: string;
  mode?: ExecutionMode;
  triggerPayload?: Record<string, unknown>;
  replayFromRunId?: string;
  replayFromNodeId?: string;
  signal?: AbortSignal;
  onEvent?: (event: ExecutionEvent) => void;
}

export interface WorkflowEngineDeps {
  nodeRegistry: NodeRegistry;
  providerRegistry: ProviderRegistry;
  secretStore: SecretStore;
  runRepository: RunRepository;
  policyRepository: PolicyRepository;
  auditLogRepository: AuditLogRepository;
  logger: Logger;
  metrics: MetricsCollector;
  tracer?: EngineTracer;
  maxNodesPerWorkflow?: number;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(
        new BeaconError({
          code: 'EXECUTION_CANCELLED',
          category: 'cancelled',
          message: 'Workflow execution was cancelled during retry wait.',
          fixHint: 'Re-run the workflow if cancellation was unintentional.',
        }),
      );
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(
        new BeaconError({
          code: 'EXECUTION_CANCELLED',
          category: 'cancelled',
          message: 'Workflow execution was cancelled.',
          fixHint: 'Re-run the workflow if cancellation was unintentional.',
        }),
      );
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export class WorkflowEngine {
  private readonly deps: WorkflowEngineDeps;
  private readonly tracer: EngineTracer;

  constructor(deps: WorkflowEngineDeps) {
    this.deps = deps;
    this.tracer = deps.tracer ?? noopTracer;
  }

  public async execute(
    workflow: WorkflowDefinition,
    options: ExecuteWorkflowOptions = {},
  ): Promise<ExecutionRun> {
    const runId = options.runId ?? randomUUID();
    const correlationId = options.correlationId ?? randomUUID();
    const mode: ExecutionMode = options.mode ?? 'manual';
    const isDryRun = mode === 'dry_run';
    const startedMs = Date.now();
    const startedAt = new Date(startedMs).toISOString();
    const parentController = new AbortController();

    if (options.signal) {
      if (options.signal.aborted) {
        parentController.abort(options.signal.reason);
      } else {
        options.signal.addEventListener(
          'abort',
          () => parentController.abort(options.signal?.reason),
          {
            once: true,
          },
        );
      }
    }

    const log = this.deps.logger.child({
      correlationId,
      workflowId: workflow.id,
      runId,
    });

    const run: ExecutionRun = {
      id: runId,
      workflowId: workflow.id,
      workflowName: workflow.name,
      workflowVersion: workflow.version,
      correlationId,
      status: isDryRun ? 'dry_run' : 'running',
      mode,
      ...(options.replayFromRunId ? { replayFromRunId: options.replayFromRunId } : {}),
      ...(options.replayFromNodeId ? { replayFromNodeId: options.replayFromNodeId } : {}),
      triggerPayload: options.triggerPayload ?? {},
      startedAt,
      totalTokens: 0,
      totalCostUsd: 0,
      nodeExecutions: [],
    };

    const runSpan = this.tracer.startSpan('workflow.execute', {
      workflowId: workflow.id,
      runId,
      correlationId,
      mode,
    });

    await this.deps.runRepository.save(run);
    options.onEvent?.({ type: 'run:started', runId, workflowId: workflow.id, correlationId });
    log.info('Workflow execution started', { mode });

    const knownSecrets: string[] = [];
    const nodeOutputs = new Map<string, { port: string; data: Record<string, unknown> }>();

    try {
      const graph = analyzeWorkflowGraph(workflow, this.deps.maxNodesPerWorkflow ?? 200);

      let replayTargets: Set<string> | null = null;
      if (options.replayFromNodeId) {
        if (!graph.nodeMap.has(options.replayFromNodeId)) {
          throw new BeaconError({
            code: 'REPLAY_NODE_NOT_FOUND',
            category: 'not_found',
            message: `Replay start node "${options.replayFromNodeId}" does not exist in workflow.`,
            fixHint: 'Select a valid node on the canvas to replay from.',
          });
        }
        replayTargets = collectDownstreamNodes(workflow, options.replayFromNodeId);

        if (options.replayFromRunId) {
          const priorRun = await this.deps.runRepository.getById(options.replayFromRunId);
          if (!priorRun) {
            throw new BeaconError({
              code: 'PRIOR_RUN_NOT_FOUND',
              category: 'not_found',
              message: `Prior run "${options.replayFromRunId}" was not found for replay.`,
              fixHint: 'Choose an existing run from Run History.',
            });
          }
          for (const prevExec of priorRun.nodeExecutions) {
            if (!replayTargets.has(prevExec.nodeId) && prevExec.status === 'completed') {
              const outObj =
                prevExec.output && typeof prevExec.output === 'object'
                  ? (prevExec.output as Record<string, unknown>)
                  : { value: prevExec.output };
              nodeOutputs.set(prevExec.nodeId, { port: 'main', data: outObj });
              run.nodeExecutions.push({
                ...prevExec,
                id: randomUUID(),
                runId,
              });
            }
          }
        }
      }

      for (const nodeId of graph.orderedNodeIds) {
        if (replayTargets && !replayTargets.has(nodeId)) {
          continue;
        }

        const node = graph.nodeMap.get(nodeId);
        if (!node) continue;

        const incomingEdges = workflow.edges.filter((e) => e.targetNodeId === node.id);

        // If node has incoming edges, check whether at least one upstream edge matched its sourcePort
        let nodeInput: Record<string, unknown>;
        if (incomingEdges.length === 0) {
          nodeInput = options.triggerPayload ?? {};
        } else {
          const matchedPayloads: Array<{ sourceNodeId: string; data: Record<string, unknown> }> =
            [];
          for (const edge of incomingEdges) {
            const upstream = nodeOutputs.get(edge.sourceNodeId);
            if (upstream && upstream.port === edge.sourcePort) {
              matchedPayloads.push({ sourceNodeId: edge.sourceNodeId, data: upstream.data });
            }
          }
          if (matchedPayloads.length === 0) {
            // Branch not taken
            continue;
          }
          nodeInput =
            matchedPayloads.length === 1
              ? (matchedPayloads[0]?.data ?? {})
              : Object.fromEntries(matchedPayloads.map((m) => [m.sourceNodeId, m.data]));
        }

        if (parentController.signal.aborted) {
          throw new BeaconError({
            code: 'EXECUTION_CANCELLED',
            category: 'cancelled',
            message: 'Workflow run was cancelled before executing next node.',
            fixHint: 'Start a new run when ready.',
          });
        }

        const nodeDef = this.deps.nodeRegistry.get(node.type);
        const validatedParams = validateNodeParameters(
          node.id,
          nodeDef.parameters,
          node.parameters,
        );

        let credentials: Record<string, string> = {};
        if (node.credentialId) {
          credentials = await this.deps.secretStore.decryptForExecution(node.credentialId);
          for (const secretVal of Object.values(credentials)) {
            if (secretVal) knownSecrets.push(secretVal);
          }
          await this.deps.auditLogRepository.append({
            id: randomUUID(),
            eventType: 'credential_accessed',
            actor: 'engine',
            workflowId: workflow.id,
            resourceId: node.credentialId,
            details: { runId, nodeId: node.id },
            timestamp: new Date().toISOString(),
          });
        } else if (nodeDef.credentials.some((c) => c.required)) {
          throw new BeaconError({
            code: 'MISSING_NODE_CREDENTIAL',
            category: 'validation',
            message: `Node "${node.name}" requires a credential of type "${nodeDef.credentials.find((c) => c.required)?.type}".`,
            fixHint: 'Select or create a credential in the node inspector.',
            details: { nodeId: node.id },
          });
        }

        // Server-side policy check in both dry-run and real execution if node specifies provider/model
        if (
          typeof validatedParams['provider'] === 'string' &&
          typeof validatedParams['model'] === 'string'
        ) {
          await this.enforceModelPolicy(
            workflow.id,
            validatedParams['provider'],
            validatedParams['model'],
          );
        }

        if (isDryRun) {
          const dryRecord: NodeExecutionRecord = {
            id: randomUUID(),
            runId,
            nodeId: node.id,
            nodeType: node.type,
            nodeName: node.name,
            status: 'dry_run',
            attempt: 1,
            startedAt: new Date().toISOString(),
            finishedAt: new Date().toISOString(),
            durationMs: 0,
            input: redactSecrets(nodeInput, knownSecrets),
            output: {
              dryRun: true,
              validatedParameters: redactSecrets(validatedParams, knownSecrets),
            },
          };
          run.nodeExecutions.push(dryRecord);
          nodeOutputs.set(node.id, { port: nodeDef.outputs[0]?.name ?? 'main', data: nodeInput });
          continue;
        }

        const result = await this.executeNodeWithRetry({
          run,
          workflow,
          node,
          nodeInput,
          validatedParams,
          credentials,
          knownSecrets,
          parentSignal: parentController.signal,
          log,
          onEvent: options.onEvent,
        });

        if (result) {
          nodeOutputs.set(node.id, result);
        }
      }

      if (!isDryRun) {
        run.status = 'completed';
      }
    } catch (err) {
      const beaconErr = toBeaconError(err);
      run.status = beaconErr.category === 'cancelled' ? 'cancelled' : 'failed';
      run.error = {
        code: beaconErr.code,
        category: beaconErr.category,
        message: beaconErr.message,
        fixHint: beaconErr.fixHint,
        retryable: beaconErr.retryable,
      };
      runSpan.setError(beaconErr);
      log.error('Workflow execution failed', {
        code: beaconErr.code,
        category: beaconErr.category,
        error: beaconErr.message,
      });
    } finally {
      const finishedMs = Date.now();
      run.finishedAt = new Date(finishedMs).toISOString();
      run.durationMs = finishedMs - startedMs;
      this.deps.metrics.recordRun(run.status, run.durationMs);
      await this.deps.runRepository.save(run);
      runSpan.end();
      options.onEvent?.({ type: 'run:completed', run });
    }

    return run;
  }

  private async enforceModelPolicy(
    workflowId: string,
    provider: string,
    model: string,
  ): Promise<void> {
    const policy = await this.deps.policyRepository.getPolicy();
    const decision = evaluateModelPolicy(policy, { provider, model, workflowId });
    if (!decision.allowed) {
      this.deps.metrics.recordPolicyDenial();
      await this.deps.auditLogRepository.append({
        id: randomUUID(),
        eventType: 'policy_denied',
        actor: 'engine',
        workflowId,
        resourceId: `${provider}/${model}`,
        details: { ruleId: decision.ruleId, reason: decision.reason },
        timestamp: new Date().toISOString(),
      });
      throw new BeaconError({
        code: 'MODEL_POLICY_DENIED',
        category: 'policy_denied',
        message: `Model "${provider}/${model}" is blocked by policy rule "${decision.ruleId}": ${decision.reason}`,
        fixHint:
          'Choose an allowed model in the node inspector or update the workspace Model Policy.',
        details: { provider, model, ruleId: decision.ruleId },
      });
    }
  }

  private async executeNodeWithRetry(params: {
    run: ExecutionRun;
    workflow: WorkflowDefinition;
    node: WorkflowNode;
    nodeInput: Record<string, unknown>;
    validatedParams: Record<string, unknown>;
    credentials: Record<string, string>;
    knownSecrets: string[];
    parentSignal: AbortSignal;
    log: Logger;
    onEvent: ((event: ExecutionEvent) => void) | undefined;
  }): Promise<{ port: string; data: Record<string, unknown> } | null> {
    const {
      run,
      workflow,
      node,
      nodeInput,
      validatedParams,
      credentials,
      knownSecrets,
      parentSignal,
      log,
      onEvent,
    } = params;
    const nodeDef = this.deps.nodeRegistry.get(node.type);
    const retry = node.retryPolicy ?? DEFAULT_RETRY_POLICY;
    const maxAttempts = Math.max(1, retry.maxAttempts);

    let lastError: BeaconError | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const nodeStartedMs = Date.now();
      const record: NodeExecutionRecord = {
        id: randomUUID(),
        runId: run.id,
        nodeId: node.id,
        nodeType: node.type,
        nodeName: node.name,
        status: 'running',
        attempt,
        startedAt: new Date(nodeStartedMs).toISOString(),
        input: redactSecrets(nodeInput, knownSecrets),
      };

      onEvent?.({
        type: 'node:started',
        runId: run.id,
        nodeId: node.id,
        nodeName: node.name,
        attempt,
      });

      const nodeController = new AbortController();
      const onParentAbort = () => nodeController.abort(parentSignal.reason);
      parentSignal.addEventListener('abort', onParentAbort, { once: true });

      const timeoutMs = node.timeoutMs ?? 60_000;
      const timeoutHandle = setTimeout(() => {
        nodeController.abort(
          new BeaconError({
            code: 'NODE_TIMEOUT',
            category: 'timeout',
            message: `Node "${node.name}" exceeded timeout of ${timeoutMs}ms.`,
            fixHint: 'Increase the node timeout or check the downstream service latency.',
            retryable: true,
          }),
        );
      }, timeoutMs);

      const nodeSpan = this.tracer.startSpan('node.execute', {
        workflowId: workflow.id,
        runId: run.id,
        nodeId: node.id,
        nodeType: node.type,
        attempt,
      });

      let recordedUsage: TokenUsage | undefined;
      let recordedCost = 0;

      try {
        const result = await nodeDef.execute({
          runId: run.id,
          workflowId: workflow.id,
          nodeId: node.id,
          correlationId: run.correlationId,
          input: nodeInput,
          parameters: validatedParams,
          credentials,
          signal: nodeController.signal,
          logger: log.child({ nodeId: node.id }),
          reportProgress: (percent, message) => {
            onEvent?.({
              type: 'node:progress',
              runId: run.id,
              nodeId: node.id,
              percent,
              ...(message !== undefined ? { message } : {}),
            });
          },
          emitStreamChunk: (delta, done = false) => {
            onEvent?.({
              type: 'node:stream',
              runId: run.id,
              nodeId: node.id,
              delta,
              done,
            });
          },
          getProvider: (providerId) => this.deps.providerRegistry.get(providerId),
          assertModelAllowed: async (providerId, modelId) => {
            await this.enforceModelPolicy(workflow.id, providerId, modelId);
          },
          recordTokenUsage: (usage, costUsd) => {
            recordedUsage = usage;
            recordedCost += costUsd;
            run.totalTokens += usage.totalTokens;
            run.totalCostUsd = Number((run.totalCostUsd + costUsd).toFixed(8));
            const providerId =
              typeof validatedParams['provider'] === 'string'
                ? validatedParams['provider']
                : 'unknown';
            const modelId =
              typeof validatedParams['model'] === 'string' ? validatedParams['model'] : 'unknown';
            this.deps.metrics.recordTokens(providerId, modelId, usage.totalTokens);
          },
        });

        const nodeFinishedMs = Date.now();
        record.status = 'completed';
        record.finishedAt = new Date(nodeFinishedMs).toISOString();
        record.durationMs = nodeFinishedMs - nodeStartedMs;
        record.output = redactSecrets(result.data, knownSecrets);
        if (recordedUsage) {
          record.tokenUsage = recordedUsage;
          record.costUsd = recordedCost;
        }

        run.nodeExecutions.push(record);
        await this.deps.runRepository.save(run);
        nodeSpan.end();

        onEvent?.({
          type: 'node:completed',
          runId: run.id,
          nodeId: node.id,
          durationMs: record.durationMs,
          output: record.output,
        });

        return result;
      } catch (err) {
        const abortReason: unknown = nodeController.signal.reason;
        const reason: unknown =
          nodeController.signal.aborted && abortReason !== undefined ? abortReason : err;
        const beaconErr = toBeaconError(reason);
        lastError = beaconErr;

        const nodeFinishedMs = Date.now();
        record.status = beaconErr.category === 'cancelled' ? 'cancelled' : 'failed';
        record.finishedAt = new Date(nodeFinishedMs).toISOString();
        record.durationMs = nodeFinishedMs - nodeStartedMs;
        record.error = {
          code: beaconErr.code,
          category: beaconErr.category,
          message: beaconErr.message,
          fixHint: beaconErr.fixHint,
          retryable: beaconErr.retryable,
        };
        run.nodeExecutions.push(record);
        await this.deps.runRepository.save(run);
        nodeSpan.setError(beaconErr);
        nodeSpan.end();

        onEvent?.({
          type: 'node:failed',
          runId: run.id,
          nodeId: node.id,
          error: beaconErr.message,
          fixHint: beaconErr.fixHint,
        });

        if (attempt < maxAttempts && beaconErr.retryable && !parentSignal.aborted) {
          const delay = Math.min(
            retry.maxDelayMs,
            retry.initialDelayMs * Math.pow(retry.backoffFactor, attempt - 1),
          );
          log.warn('Retrying failed node', {
            nodeId: node.id,
            attempt,
            nextDelayMs: delay,
            error: beaconErr.message,
          });
          await sleep(delay, parentSignal);
          continue;
        }

        if (node.continueOnError) {
          return {
            port: 'error',
            data: { error: record.error },
          };
        }
        throw beaconErr;
      } finally {
        clearTimeout(timeoutHandle);
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    }

    throw (
      lastError ??
      new BeaconError({
        code: 'NODE_EXECUTION_FAILED',
        category: 'unknown',
        message: `Node "${node.name}" failed after ${maxAttempts} attempt(s).`,
        fixHint: 'Inspect the node execution logs for details.',
      })
    );
  }
}
