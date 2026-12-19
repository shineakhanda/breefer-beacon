import { useRef, useState, type DragEvent, type MouseEvent } from 'react';
import type { NodeCatalogItem, WorkflowEdge, WorkflowNode } from '../api/types';
import { useI18n } from '../i18n/I18nContext';
import { categorySlug, nodeTypeLabel } from '../utils/category';
import { NodeIcon } from './NodeIcon';

interface WorkflowCanvasProps {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  catalog: NodeCatalogItem[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onSelectNode: (nodeId: string | null) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onConnect: (
    sourceNodeId: string,
    sourcePort: string,
    targetNodeId: string,
    targetPort: string,
  ) => void;
  onUndo: () => void;
  onRedo: () => void;
  onDropNode?: (nodeType: string, x: number, y: number) => void;
  onAutoArrange?: () => void;
}

const NODE_WIDTH = 236;
const NODE_HEIGHT = 84;
const GRID_SIZE = 20;

function snap(value: number, enabled: boolean): number {
  return enabled ? Math.round(value / GRID_SIZE) * GRID_SIZE : Math.round(value);
}

function outputPortY(index: number, count: number): number {
  if (count <= 1) return NODE_HEIGHT / 2;
  const spacing = 18;
  const start = NODE_HEIGHT / 2 - ((count - 1) * spacing) / 2;
  return start + index * spacing;
}

export function WorkflowCanvas(props: WorkflowCanvasProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 30, y: 24 });
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showMinimap, setShowMinimap] = useState(true);
  const [pendingSource, setPendingSource] = useState<{ nodeId: string; port: string } | null>(null);

  const dragStateRef = useRef<
    | { kind: 'node'; nodeId: string; startX: number; startY: number; origX: number; origY: number }
    | { kind: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number }
    | null
  >(null);

  const handleCanvasMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget || (e.target as HTMLElement).dataset['canvasBg'] === 'true') {
      props.onSelectNode(null);
      props.onSelectEdge(null);
      setPendingSource(null);
      dragStateRef.current = {
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
      };
    }
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    if (drag.kind === 'pan') {
      setPan({
        x: drag.origPanX + (e.clientX - drag.startX),
        y: drag.origPanY + (e.clientY - drag.startY),
      });
    } else if (drag.kind === 'node') {
      const dx = (e.clientX - drag.startX) / zoom;
      const dy = (e.clientY - drag.startY) / zoom;
      props.onMoveNode(
        drag.nodeId,
        snap(Math.max(0, drag.origX + dx), snapToGrid),
        snap(Math.max(0, drag.origY + dy), snapToGrid),
      );
    }
  };

  const handleMouseUp = () => {
    dragStateRef.current = null;
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('application/x-breefer-node')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    const nodeType = e.dataTransfer.getData('application/x-breefer-node');
    if (!nodeType || !props.onDropNode) return;
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const rawX = (e.clientX - rect.left - pan.x) / zoom - NODE_WIDTH / 2;
    const rawY = (e.clientY - rect.top - pan.y) / zoom - NODE_HEIGHT / 2;
    props.onDropNode(
      nodeType,
      snap(Math.max(0, rawX), snapToGrid),
      snap(Math.max(0, rawY), snapToGrid),
    );
  };

  const handleFitView = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    const width = rect?.width ?? 800;
    const height = rect?.height ?? 500;
    if (props.nodes.length === 0) {
      setZoom(1);
      setPan({ x: 30, y: 24 });
      return;
    }

    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const node of props.nodes) {
      minX = Math.min(minX, node.position.x);
      minY = Math.min(minY, node.position.y);
      maxX = Math.max(maxX, node.position.x + NODE_WIDTH);
      maxY = Math.max(maxY, node.position.y + NODE_HEIGHT);
    }
    const pad = 56;
    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const nextZoom = Math.min(
      1.35,
      Math.max(0.35, Math.min((width - pad * 2) / contentW, (height - pad * 2) / contentH)),
    );
    const nextPan = {
      x: Math.round((width - contentW * nextZoom) / 2 - minX * nextZoom),
      y: Math.round((height - contentH * nextZoom) / 2 - minY * nextZoom),
    };
    setZoom(Number(nextZoom.toFixed(2)));
    setPan(nextPan);
  };

  const catalogById = new Map(props.catalog.map((c) => [c.id, c]));

  const computeEdgePath = (edge: WorkflowEdge): { path: string; category: string } | null => {
    const src = props.nodes.find((n) => n.id === edge.sourceNodeId);
    const dst = props.nodes.find((n) => n.id === edge.targetNodeId);
    if (!src || !dst) return null;
    const srcDef = catalogById.get(src.type);
    const outPorts = srcDef?.outputs ?? [{ name: 'main', type: 'json' }];
    const rawIndex = outPorts.findIndex((p) => p.name === edge.sourcePort);
    const portIndex = Math.max(0, rawIndex);
    const y1 = src.position.y + outputPortY(portIndex, outPorts.length);
    const x1 = src.position.x + NODE_WIDTH;
    const y2 = dst.position.y + NODE_HEIGHT / 2;
    const x2 = dst.position.x;
    const dx = Math.max(56, Math.abs(x2 - x1) * 0.5);
    return {
      path: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`,
      category: srcDef?.category ?? '',
    };
  };

  return (
    <div
      ref={containerRef}
      className="canvas-wrapper"
      role="region"
      aria-label={t('nav.editor')}
      onMouseDown={handleCanvasMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {props.nodes.length === 0 && (
        <div className="canvas-empty-hint" data-canvas-bg="true">
          <strong>{t('canvas.dropHint')}</strong>
          <span>{t('canvas.emptyState')}</span>
        </div>
      )}

      {pendingSource && <div className="canvas-connect-hint">{t('canvas.connectHint')}</div>}

      <div
        data-canvas-bg="true"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
          position: 'absolute',
          inset: 0,
        }}
      >
        <svg
          data-canvas-bg="true"
          width="4000"
          height="3000"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            overflow: 'visible',
            pointerEvents: 'none',
          }}
        >
          <defs>
            <marker
              id="beacon-arrow"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--edge-color)" />
            </marker>
            <marker
              id="beacon-arrow-selected"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--accent)" />
            </marker>
          </defs>
          {props.edges.map((edge) => {
            const geometry = computeEdgePath(edge);
            if (!geometry) return null;
            const selected = edge.id === props.selectedEdgeId;
            return (
              <g key={edge.id}>
                <path
                  d={geometry.path}
                  className="canvas-edge-hit"
                  onClick={(e) => {
                    e.stopPropagation();
                    props.onSelectEdge(edge.id);
                    props.onSelectNode(null);
                  }}
                />
                <path
                  d={geometry.path}
                  className={`canvas-edge${selected ? ' selected' : ''}`}
                  style={{ pointerEvents: 'none' }}
                  markerEnd={`url(#${selected ? 'beacon-arrow-selected' : 'beacon-arrow'})`}
                />
              </g>
            );
          })}
        </svg>

        {props.nodes.map((node) => {
          const def = catalogById.get(node.type);
          const isSelected = node.id === props.selectedNodeId;
          const category = def?.category ?? '';
          const slug = categorySlug(category);
          const inputs = def?.inputs ?? [{ name: 'main', type: 'json' }];
          const outputs = def?.outputs ?? [{ name: 'main', type: 'json' }];
          const hasInputs = inputs.length > 0;
          const hasOutputs = outputs.length > 0;

          return (
            <div
              key={node.id}
              role="button"
              tabIndex={0}
              aria-label={node.name}
              aria-pressed={isSelected}
              className={`canvas-node cat-${slug}${isSelected ? ' selected' : ''}${
                def?.custom ? ' custom' : ''
              }`}
              style={{
                left: node.position.x,
                top: node.position.y,
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                props.onSelectNode(node.id);
                props.onSelectEdge(null);
                dragStateRef.current = {
                  kind: 'node',
                  nodeId: node.id,
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: node.position.x,
                  origY: node.position.y,
                };
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  props.onSelectNode(node.id);
                }
              }}
            >
              <div className="canvas-node-header">
                <span className="node-icon-badge">
                  <NodeIcon icon={def?.icon ?? 'puzzle'} size={15} />
                </span>
                <div className="node-title-block">
                  <span className="node-title">{node.name}</span>
                  <span className="node-category">{category || node.type}</span>
                </div>
              </div>
              <div className="canvas-node-body">
                <span className="node-type-chip">{nodeTypeLabel(node.type)}</span>
              </div>

              {hasInputs && (
                <button
                  type="button"
                  className="port-btn port-in"
                  title="Input port"
                  aria-label={`${node.name} input port`}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (pendingSource && pendingSource.nodeId !== node.id) {
                      props.onConnect(
                        pendingSource.nodeId,
                        pendingSource.port,
                        node.id,
                        inputs[0]?.name ?? 'main',
                      );
                      setPendingSource(null);
                    }
                  }}
                />
              )}

              {hasOutputs &&
                outputs.map((outPort, idx) => {
                  const active =
                    pendingSource?.nodeId === node.id && pendingSource?.port === outPort.name;
                  const top = outputPortY(idx, outputs.length) - 7;
                  return (
                    <div key={outPort.name}>
                      {outputs.length > 1 && (
                        <span className="port-label" style={{ top: top + 1 }}>
                          {outPort.name}
                        </span>
                      )}
                      <button
                        type="button"
                        className={`port-btn port-out${active ? ' active' : ''}`}
                        style={{ top }}
                        title={`Output port: ${outPort.name}`}
                        aria-label={`${node.name} output port ${outPort.name}`}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPendingSource((prev) =>
                            prev?.nodeId === node.id && prev?.port === outPort.name
                              ? null
                              : { nodeId: node.id, port: outPort.name },
                          );
                        }}
                      />
                    </div>
                  );
                })}
            </div>
          );
        })}
      </div>

      <div className="canvas-controls">
        <button
          type="button"
          className="btn btn-sm"
          disabled={!props.canUndo}
          onClick={props.onUndo}
        >
          {t('canvas.undo')}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={!props.canRedo}
          onClick={props.onRedo}
        >
          {t('canvas.redo')}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.1).toFixed(2))))}
          title={t('canvas.zoomOut')}
        >
          −
        </button>
        <span className="canvas-zoom">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setZoom((z) => Math.min(2, Number((z + 0.1).toFixed(2))))}
          title={t('canvas.zoomIn')}
        >
          +
        </button>
        <button type="button" className="btn btn-sm" onClick={handleFitView}>
          {t('canvas.fitView')}
        </button>
        {props.onAutoArrange && (
          <button type="button" className="btn btn-sm" onClick={props.onAutoArrange}>
            {t('canvas.autoArrange')}
          </button>
        )}
        <label className="canvas-check">
          <input
            type="checkbox"
            checked={snapToGrid}
            onChange={(e) => setSnapToGrid(e.target.checked)}
          />
          {t('canvas.snapGrid')}
        </label>
        <label className="canvas-check">
          <input
            type="checkbox"
            checked={showMinimap}
            onChange={(e) => setShowMinimap(e.target.checked)}
          />
          {t('canvas.minimap')}
        </label>
      </div>

      {showMinimap && (
        <div className="minimap" aria-label={t('canvas.minimap')}>
          <svg width="160" height="96" viewBox="0 0 1600 1000">
            {props.edges.map((edge) => {
              const src = props.nodes.find((n) => n.id === edge.sourceNodeId);
              const dst = props.nodes.find((n) => n.id === edge.targetNodeId);
              if (!src || !dst) return null;
              return (
                <line
                  key={edge.id}
                  x1={Math.max(0, src.position.x) + NODE_WIDTH / 2}
                  y1={Math.max(0, src.position.y) + NODE_HEIGHT / 2}
                  x2={Math.max(0, dst.position.x) + NODE_WIDTH / 2}
                  y2={Math.max(0, dst.position.y) + NODE_HEIGHT / 2}
                  stroke="var(--border-strong)"
                  strokeWidth={8}
                  opacity={0.5}
                />
              );
            })}
            {props.nodes.map((n) => {
              const def = catalogById.get(n.type);
              return (
                <rect
                  key={n.id}
                  className={`cat-${categorySlug(def?.category ?? '')}`}
                  x={Math.max(0, n.position.x)}
                  y={Math.max(0, n.position.y)}
                  width={NODE_WIDTH}
                  height={NODE_HEIGHT}
                  rx={14}
                  fill={n.id === props.selectedNodeId ? 'var(--accent)' : 'var(--cat-color)'}
                />
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
