import type { WorkflowDefinition, WorkflowNode } from '@breefer/core';
import { BeaconError } from '@breefer/core';

export interface GraphAnalysis {
  orderedNodeIds: string[];
  nodeMap: Map<string, WorkflowNode>;
  incomingCount: Map<string, number>;
}

/**
 * Validates DAG structure, node count limits, and computes topological order.
 */
export function analyzeWorkflowGraph(
  workflow: WorkflowDefinition,
  maxNodesPerWorkflow = 200,
): GraphAnalysis {
  if (workflow.nodes.length === 0) {
    throw new BeaconError({
      code: 'WORKFLOW_EMPTY',
      category: 'validation',
      message: `Workflow "${workflow.name}" has no nodes.`,
      fixHint: 'Add at least a trigger node to the workflow canvas before running.',
    });
  }

  if (workflow.nodes.length > maxNodesPerWorkflow) {
    throw new BeaconError({
      code: 'WORKFLOW_TOO_LARGE',
      category: 'validation',
      message: `Workflow has ${workflow.nodes.length} nodes, exceeding the limit of ${maxNodesPerWorkflow}.`,
      fixHint: 'Split the workflow into sub-workflows or increase BREEFER_MAX_NODES_PER_WORKFLOW.',
    });
  }

  const nodeMap = new Map<string, WorkflowNode>();
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const node of workflow.nodes) {
    if (nodeMap.has(node.id)) {
      throw new BeaconError({
        code: 'DUPLICATE_NODE_INSTANCE_ID',
        category: 'validation',
        message: `Duplicate node ID "${node.id}" found in workflow.`,
        fixHint: 'Ensure every node in the workflow has a unique id.',
      });
    }
    nodeMap.set(node.id, node);
    inDegree.set(node.id, 0);
    adj.set(node.id, []);
  }

  for (const edge of workflow.edges) {
    if (!nodeMap.has(edge.sourceNodeId) || !nodeMap.has(edge.targetNodeId)) {
      throw new BeaconError({
        code: 'DANGLING_EDGE',
        category: 'validation',
        message: `Edge "${edge.id}" references a missing node (${edge.sourceNodeId} -> ${edge.targetNodeId}).`,
        fixHint: 'Remove the broken edge or restore the referenced node.',
      });
    }
    adj.get(edge.sourceNodeId)?.push(edge.targetNodeId);
    inDegree.set(edge.targetNodeId, (inDegree.get(edge.targetNodeId) ?? 0) + 1);
  }

  const incomingCount = new Map(inDegree);
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      queue.push(id);
    }
  }

  const orderedNodeIds: string[] = [];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    orderedNodeIds.push(current);
    for (const next of adj.get(current) ?? []) {
      const updated = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, updated);
      if (updated === 0) {
        queue.push(next);
      }
    }
  }

  if (orderedNodeIds.length !== workflow.nodes.length) {
    throw new BeaconError({
      code: 'WORKFLOW_CYCLE_DETECTED',
      category: 'validation',
      message: 'Workflow graph contains a cycle, which cannot execute without a loop node.',
      fixHint: 'Remove cyclic connections between nodes.',
    });
  }

  return { orderedNodeIds, nodeMap, incomingCount };
}

/**
 * Returns the set of node IDs reachable from startNodeId (inclusive).
 */
export function collectDownstreamNodes(
  workflow: WorkflowDefinition,
  startNodeId: string,
): Set<string> {
  const result = new Set<string>();
  const queue = [startNodeId];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || result.has(current)) continue;
    result.add(current);
    for (const edge of workflow.edges) {
      if (edge.sourceNodeId === current && !result.has(edge.targetNodeId)) {
        queue.push(edge.targetNodeId);
      }
    }
  }
  return result;
}
