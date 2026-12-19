import { useRef, useState, type MouseEvent } from 'react';
import type { NodeCatalogItem, WorkflowEdge, WorkflowNode } from '../api/types';
import { useI18n } from '../i18n/I18nContext';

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
}

const NODE_WIDTH = 220;
const NODE_HEIGHT = 74;
const GRID_SIZE = 20;

function snap(value: number, enabled: boolean): number {
  return enabled ? Math.round(value / GRID_SIZE) * GRID_SIZE : Math.round(value);
}

export function WorkflowCanvas(props: WorkflowCanvasProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 20, y: 20 });
  const [snapToGrid, setSnapToGrid] = useState(true);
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
        snap(drag.origX + dx, snapToGrid),
        snap(drag.origY + dy, snapToGrid),
      );
    }
  };

  const handleMouseUp = () => {
    dragStateRef.current = null;
  };

  const catalogById = new Map(props.catalog.map((c) => [c.id, c]));

  const computeEdgePath = (edge: WorkflowEdge): string | null => {
    const src = props.nodes.find((n) => n.id === edge.sourceNodeId);
    const dst = props.nodes.find((n) => n.id === edge.targetNodeId);
    if (!src || !dst) return null;
    const srcDef = catalogById.get(src.type);
    const outPorts = srcDef?.outputs ?? [{ name: 'main', type: 'json' }];
    const portIndex = Math.max(
      0,
      outPorts.findIndex((p) => p.name === edge.sourcePort),
    );
    const portOffset = outPorts.length > 1 ? 42 + portIndex * 22 : NODE_HEIGHT / 2;
    const x1 = src.position.x + NODE_WIDTH;
    const y1 = src.position.y + portOffset;
    const x2 = dst.position.x;
    const y2 = dst.position.y + NODE_HEIGHT / 2;
    const dx = Math.max(50, Math.abs(x2 - x1) * 0.5);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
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
    >
      {props.nodes.length === 0 && (
        <div
          data-canvas-bg="true"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-muted)',
            pointerEvents: 'none',
          }}
        >
          {t('canvas.emptyState')}
        </div>
      )}

      {pendingSource && (
        <div
          style={{
            position: 'absolute',
            top: 10,
            insetInlineStart: 12,
            zIndex: 10,
            background: 'var(--accent-subtle)',
            color: 'var(--accent)',
            border: '1px solid var(--accent)',
            borderRadius: 'var(--radius-sm)',
            padding: '4px 8px',
            fontSize: 'var(--text-xs)',
          }}
        >
          {t('canvas.connectHint')}
        </div>
      )}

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
          {props.edges.map((edge) => {
            const path = computeEdgePath(edge);
            if (!path) return null;
            const selected = edge.id === props.selectedEdgeId;
            return (
              <path
                key={edge.id}
                d={path}
                fill="none"
                stroke={selected ? 'var(--accent)' : 'var(--border-strong)'}
                strokeWidth={selected ? 3 : 2}
                style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                onClick={(e) => {
                  e.stopPropagation();
                  props.onSelectEdge(edge.id);
                  props.onSelectNode(null);
                }}
              />
            );
          })}
        </svg>

        {props.nodes.map((node) => {
          const def = catalogById.get(node.type);
          const isSelected = node.id === props.selectedNodeId;
          const hasInputs = (def?.inputs.length ?? 1) > 0;
          const hasOutputs = (def?.outputs.length ?? 1) > 0;

          return (
            <div
              key={node.id}
              role="button"
              tabIndex={0}
              aria-label={node.name}
              aria-pressed={isSelected}
              className={`canvas-node${isSelected ? ' selected' : ''}`}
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
                <span
                  style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {node.name}
                </span>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                  {def?.category ?? node.type}
                </span>
              </div>
              <div className="canvas-node-body" style={{ alignItems: 'center' }}>
                {hasInputs ? (
                  <button
                    type="button"
                    className="port-btn"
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
                          def?.inputs[0]?.name ?? 'main',
                        );
                        setPendingSource(null);
                      }
                    }}
                  />
                ) : (
                  <span />
                )}

                <span className="mono" style={{ fontSize: '11px' }}>
                  {node.type.replace('breefer.', '')}
                </span>

                {hasOutputs ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      alignItems: 'flex-end',
                    }}
                  >
                    {(def?.outputs ?? [{ name: 'main', type: 'json' }]).map((outPort) => (
                      <div
                        key={outPort.name}
                        style={{ display: 'flex', alignItems: 'center', gap: 4 }}
                      >
                        {(def?.outputs.length ?? 0) > 1 && (
                          <span
                            className="mono"
                            style={{ fontSize: '10px', color: 'var(--text-muted)' }}
                          >
                            {outPort.name}
                          </span>
                        )}
                        <button
                          type="button"
                          className={`port-btn${
                            pendingSource?.nodeId === node.id &&
                            pendingSource?.port === outPort.name
                              ? ' active'
                              : ''
                          }`}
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
                    ))}
                  </div>
                ) : (
                  <span />
                )}
              </div>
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
          onClick={() => setZoom((z) => Math.min(2, Number((z + 0.1).toFixed(2))))}
        >
          + {t('canvas.zoomIn')}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.1).toFixed(2))))}
        >
          - {t('canvas.zoomOut')}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            setZoom(1);
            setPan({ x: 20, y: 20 });
          }}
        >
          {t('canvas.resetView')}
        </button>
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 'var(--text-xs)',
            paddingInline: 4,
          }}
        >
          <input
            type="checkbox"
            checked={snapToGrid}
            onChange={(e) => setSnapToGrid(e.target.checked)}
          />
          {t('canvas.snapGrid')}
        </label>
      </div>

      <div className="minimap" aria-label={t('canvas.minimap')}>
        <svg width="160" height="100" viewBox="0 0 1600 1000">
          {props.nodes.map((n) => (
            <rect
              key={n.id}
              x={Math.max(0, n.position.x)}
              y={Math.max(0, n.position.y)}
              width={NODE_WIDTH}
              height={NODE_HEIGHT}
              rx={12}
              fill={n.id === props.selectedNodeId ? 'var(--accent)' : 'var(--border-strong)'}
            />
          ))}
        </svg>
      </div>
    </div>
  );
}
