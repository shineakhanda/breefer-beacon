import { useEffect, useRef, useState, type DragEvent, type MouseEvent } from 'react';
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
  nodeStates?: Record<string, { status: string; durationMs?: number }>;
}

interface ConnectingState {
  sourceNodeId: string;
  sourcePort: string;
  startX: number;
  startY: number;
  cursorX: number;
  cursorY: number;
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
  const [viewport, setViewport] = useState({ width: 800, height: 500 });
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showMinimap, setShowMinimap] = useState(true);
  const [pendingSource, setPendingSource] = useState<{ nodeId: string; port: string } | null>(null);
  const [connecting, setConnecting] = useState<ConnectingState | null>(null);

  const dragStateRef = useRef<
    | { kind: 'node'; nodeId: string; startX: number; startY: number; origX: number; origY: number }
    | { kind: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number }
    | null
  >(null);
  const connectDragRef = useRef<{ sourceNodeId: string; sourcePort: string } | null>(null);
  const connectStartClientRef = useRef<{ x: number; y: number } | null>(null);
  const connectMovedRef = useRef(false);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      setViewport({ width: element.clientWidth, height: element.clientHeight });
    };
    update();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(element);
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  const toGraphCoords = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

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
    if (connectDragRef.current) {
      const startClient = connectStartClientRef.current;
      if (startClient && Math.hypot(e.clientX - startClient.x, e.clientY - startClient.y) > 6) {
        connectMovedRef.current = true;
      }
      if (connectMovedRef.current) {
        const cursor = toGraphCoords(e.clientX, e.clientY);
        setConnecting((prev) => (prev ? { ...prev, cursorX: cursor.x, cursorY: cursor.y } : prev));
      }
      return;
    }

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
    if (connectDragRef.current) {
      connectDragRef.current = null;
      connectStartClientRef.current = null;
      setConnecting(null);
    }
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
    const width = rect?.width ?? viewport.width;
    const height = rect?.height ?? viewport.height;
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

  const minimapBounds = (() => {
    if (props.nodes.length === 0) {
      return { x: -300, y: -200, width: 1600, height: 1000 };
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
    const pad = 260;
    return {
      x: minX - pad,
      y: minY - pad,
      width: Math.max(800, maxX - minX + pad * 2),
      height: Math.max(500, maxY - minY + pad * 2),
    };
  })();

  const handleMinimapClick = (e: MouseEvent<HTMLDivElement>) => {
    const svg = e.currentTarget.querySelector('svg');
    const mapRect = svg?.getBoundingClientRect() ?? e.currentTarget.getBoundingClientRect();
    if (mapRect.width === 0 || mapRect.height === 0) return;
    const nx = (e.clientX - mapRect.left) / mapRect.width;
    const ny = (e.clientY - mapRect.top) / mapRect.height;
    const graphX = minimapBounds.x + nx * minimapBounds.width;
    const graphY = minimapBounds.y + ny * minimapBounds.height;
    setPan({
      x: Math.round(viewport.width / 2 - graphX * zoom),
      y: Math.round(viewport.height / 2 - graphY * zoom),
    });
  };

  const computeEdgePath = (
    edge: WorkflowEdge,
  ): { path: string; label?: { x: number; y: number; text: string } } | null => {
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
    const hasBranch = outPorts.length > 1 || edge.sourcePort !== 'main';
    return {
      path: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`,
      ...(hasBranch
        ? {
            label: {
              x: (x1 + x2) / 2,
              y: (y1 + y2) / 2 - 6,
              text: edge.sourcePort,
            },
          }
        : {}),
    };
  };

  const connectingPath = (() => {
    if (!connecting) return null;
    const dx = Math.max(56, Math.abs(connecting.cursorX - connecting.startX) * 0.5);
    return `M ${connecting.startX} ${connecting.startY} C ${
      connecting.startX + dx
    } ${connecting.startY}, ${connecting.cursorX - dx} ${connecting.cursorY}, ${
      connecting.cursorX
    } ${connecting.cursorY}`;
  })();

  return (
    <div
      ref={containerRef}
      className={`canvas-wrapper${connecting ? ' is-connecting' : ''}`}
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

      {pendingSource && !connecting && (
        <div className="canvas-connect-hint">{t('canvas.connectHint')}</div>
      )}
      {connecting && <div className="canvas-connect-hint">{t('canvas.dragConnectHint')}</div>}
      {!pendingSource && !connecting && props.selectedEdgeId && (
        <div className="canvas-connect-hint">{t('canvas.edgeSelectedHint')}</div>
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
                {geometry.label && (
                  <text
                    className="edge-label"
                    x={geometry.label.x}
                    y={geometry.label.y}
                    textAnchor="middle"
                  >
                    {geometry.label.text}
                  </text>
                )}
              </g>
            );
          })}
          {connectingPath && (
            <path
              d={connectingPath}
              className="canvas-edge connecting"
              style={{ pointerEvents: 'none' }}
              markerEnd="url(#beacon-arrow-selected)"
            />
          )}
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
          const runtime = props.nodeStates?.[node.id];

          return (
            <div
              key={node.id}
              role="button"
              tabIndex={0}
              aria-label={node.name}
              aria-pressed={isSelected}
              data-status={runtime?.status}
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
                {runtime && (
                  <span
                    className="node-status-dot"
                    data-status={runtime.status}
                    title={`${runtime.status}${
                      runtime.durationMs !== undefined ? ` · ${runtime.durationMs} ms` : ''
                    }`}
                  />
                )}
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
                  onMouseUp={(e) => {
                    e.stopPropagation();
                    const drag = connectDragRef.current;
                    if (drag && drag.sourceNodeId !== node.id) {
                      props.onConnect(
                        drag.sourceNodeId,
                        drag.sourcePort,
                        node.id,
                        inputs[0]?.name ?? 'main',
                      );
                      connectMovedRef.current = false;
                    }
                    connectDragRef.current = null;
                    connectStartClientRef.current = null;
                    setConnecting(null);
                  }}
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
                  const portY = outputPortY(idx, outputs.length);
                  const top = portY - 7;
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
                        title={`Drag to an input port or click to start a connection (${outPort.name})`}
                        aria-label={`${node.name} output port ${outPort.name}`}
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          const cursor = toGraphCoords(e.clientX, e.clientY);
                          connectDragRef.current = {
                            sourceNodeId: node.id,
                            sourcePort: outPort.name,
                          };
                          connectStartClientRef.current = { x: e.clientX, y: e.clientY };
                          connectMovedRef.current = false;
                          dragStateRef.current = null;
                          setPendingSource(null);
                          setConnecting({
                            sourceNodeId: node.id,
                            sourcePort: outPort.name,
                            startX: node.position.x + NODE_WIDTH,
                            startY: node.position.y + portY,
                            cursorX: cursor.x,
                            cursorY: cursor.y,
                          });
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (connectMovedRef.current) {
                            connectMovedRef.current = false;
                            return;
                          }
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
        <div
          className="minimap"
          role="button"
          tabIndex={0}
          aria-label={t('canvas.minimap')}
          title={t('canvas.minimapHint')}
          onClick={handleMinimapClick}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleFitView();
            }
          }}
        >
          <svg
            width="100%"
            height="100%"
            viewBox={`${minimapBounds.x} ${minimapBounds.y} ${minimapBounds.width} ${minimapBounds.height}`}
            preserveAspectRatio="none"
          >
            {props.edges.map((edge) => {
              const src = props.nodes.find((n) => n.id === edge.sourceNodeId);
              const dst = props.nodes.find((n) => n.id === edge.targetNodeId);
              if (!src || !dst) return null;
              return (
                <line
                  key={edge.id}
                  x1={src.position.x + NODE_WIDTH / 2}
                  y1={src.position.y + NODE_HEIGHT / 2}
                  x2={dst.position.x + NODE_WIDTH / 2}
                  y2={dst.position.y + NODE_HEIGHT / 2}
                  stroke="var(--border-strong)"
                  strokeWidth={10}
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
                  x={n.position.x}
                  y={n.position.y}
                  width={NODE_WIDTH}
                  height={NODE_HEIGHT}
                  rx={14}
                  fill={n.id === props.selectedNodeId ? 'var(--accent)' : 'var(--cat-color)'}
                />
              );
            })}
            <rect
              x={-pan.x / zoom}
              y={-pan.y / zoom}
              width={viewport.width / zoom}
              height={viewport.height / zoom}
              fill="color-mix(in srgb, var(--accent) 12%, transparent)"
              stroke="var(--accent)"
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
              rx={6}
              pointerEvents="none"
            />
          </svg>
        </div>
      )}
    </div>
  );
}
