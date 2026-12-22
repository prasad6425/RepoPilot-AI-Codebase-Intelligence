import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  MarkerType,
  useReactFlow,
  ReactFlowProvider,
  Panel,
  getBezierPath,
  EdgeLabelRenderer,
  BaseEdge,
} from 'reactflow'
import dagre from '@dagrejs/dagre'
import 'reactflow/dist/style.css'
import {
  ArrowLeft, Github, Archive, Loader2, AlertCircle,
  GitFork, Search, X, ChevronRight, FileCode2,
  ArrowUpRight, ArrowDownLeft, Maximize2, RotateCcw,
  Layers,
} from 'lucide-react'
import { getRepository, getRepoDependencies } from '../services/repositoryService'

// ── Language palette ──────────────────────────────────────────────────────────

const LANG = {
  javascript: {
    border: '#3b82f6', glow: 'rgba(59,130,246,0.5)',
    bg: 'rgba(59,130,246,0.08)', dot: '#facc15',
    label: 'JS', textColor: '#93c5fd',
  },
  python: {
    border: '#06b6d4', glow: 'rgba(6,182,212,0.5)',
    bg: 'rgba(6,182,212,0.08)', dot: '#60a5fa',
    label: 'PY', textColor: '#67e8f9',
  },
  unknown: {
    border: '#475569', glow: 'rgba(71,85,105,0.4)',
    bg: 'rgba(71,85,105,0.08)', dot: '#94a3b8',
    label: '?', textColor: '#94a3b8',
  },
}
const langStyle = (l) => LANG[l] || LANG.unknown

function FileIcon({ language, size = 14 }) {
  const ls = langStyle(language)
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" fill="none">
      <rect x="1" y="1" width="9" height="12" rx="1.5"
        fill={ls.bg} stroke={ls.border} strokeWidth="1" />
      <rect x="8" y="1" width="4" height="4" rx="0.5"
        fill={ls.border} opacity="0.4" />
      <line x1="3" y1="6" x2="8" y2="6" stroke={ls.dot} strokeWidth="1" strokeLinecap="round" />
      <line x1="3" y1="8" x2="9" y2="8" stroke={ls.dot} strokeWidth="0.8" strokeLinecap="round" opacity="0.6" />
      <line x1="3" y1="10" x2="7" y2="10" stroke={ls.dot} strokeWidth="0.8" strokeLinecap="round" opacity="0.4" />
    </svg>
  )
}

// ── Dagre layout ──────────────────────────────────────────────────────────────

const NODE_W = 200
const NODE_H = 72

function computeDagreLayout(rawNodes, rawEdges) {
  const g = new dagre.graphlib.Graph()
  g.setDefaultEdgeLabel(() => ({}))
  g.setGraph({ rankdir: 'TB', nodesep: 60, ranksep: 90, marginx: 40, marginy: 40 })

  for (const n of rawNodes) g.setNode(n.id, { width: NODE_W, height: NODE_H })
  for (const e of rawEdges) g.setEdge(e.source, e.target)

  dagre.layout(g)

  const positions = new Map()
  for (const n of rawNodes) {
    const pos = g.node(n.id)
    if (pos) positions.set(n.id, { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 })
  }
  return positions
}

// Separate connected vs isolated nodes and lay them out independently
function computeLayout(rawNodes, rawEdges) {
  const connectedIds = new Set()
  for (const e of rawEdges) { connectedIds.add(e.source); connectedIds.add(e.target) }

  const connected = rawNodes.filter((n) => connectedIds.has(n.id))
  const isolated  = rawNodes.filter((n) => !connectedIds.has(n.id))

  const positions = new Map()

  // Layout connected graph with dagre
  if (connected.length > 0) {
    const connPos = computeDagreLayout(connected, rawEdges)
    for (const [id, pos] of connPos) positions.set(id, pos)
  }

  // Find bounding box of connected section to place isolated below
  let maxY = 0
  for (const pos of positions.values()) maxY = Math.max(maxY, pos.y + NODE_H)
  const isolatedStartY = connected.length > 0 ? maxY + 120 : 0

  // Grid layout for isolated nodes
  const COLS = Math.max(1, Math.ceil(Math.sqrt(isolated.length)))
  const ISO_GAP_X = 240, ISO_GAP_Y = 100
  isolated.forEach((n, i) => {
    const col = i % COLS
    const row = Math.floor(i / COLS)
    positions.set(n.id, { x: col * ISO_GAP_X, y: isolatedStartY + row * ISO_GAP_Y })
  })

  return positions
}

// ── Animated bezier edge ──────────────────────────────────────────────────────

function FlowEdge({
  id, sourceX, sourceY, targetX, targetY,
  sourcePosition, targetPosition,
  data = {},
}) {
  const [edgePath] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition })
  const active = data.active
  const stroke = active ? '#3b82f6' : '#1e2d55'
  const strokeW = active ? 2 : 1.5
  const opacity = data.dimmed ? 0.12 : 1

  return (
    <>
      {/* Glow layer when active */}
      {active && (
        <path
          d={edgePath}
          fill="none"
          stroke="#3b82f6"
          strokeWidth={6}
          opacity={0.18}
          style={{ pointerEvents: 'none' }}
        />
      )}
      <BaseEdge
        id={id}
        path={edgePath}
        style={{ stroke, strokeWidth: strokeW, opacity }}
        markerEnd={`url(#arrow-${active ? 'active' : 'idle'})`}
      />
      {/* Animated dash travelling along the edge when active */}
      {active && (
        <path
          d={edgePath}
          fill="none"
          stroke="#06b6d4"
          strokeWidth={2}
          strokeDasharray="6 40"
          opacity={0.7}
          style={{ pointerEvents: 'none' }}
        >
          <animate attributeName="stroke-dashoffset" from="46" to="0" dur="1.2s" repeatCount="indefinite" />
        </path>
      )}
    </>
  )
}

const EDGE_TYPES = { flow: FlowEdge }

export default function DependencyPage() {
  const { id } = useParams()
  const [graph, setGraph] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setGraph(null)
    setError('')
    getRepoDependencies(id).then(({ nodes, edges }) => {
      if (!active) return
      const positions = computeLayout(nodes, edges)
      setGraph({
        nodes: nodes.map(node => ({
          id: node.id,
          position: positions.get(node.id),
          data: { label: node.id },
          style: { width: NODE_W, overflowWrap: 'anywhere' },
        })),
        edges: edges.map(({ id, source, target }) => ({
          id, source, target, markerEnd: { type: MarkerType.ArrowClosed },
        })),
      })
    }).catch(() => { if (active) setError('Could not load repository dependencies.') })
    return () => { active = false }
  }, [id])

  return (
    <main className="flex h-screen flex-col">
      <header className="flex items-center gap-4 p-4">
        <Link to={`/repositories/${id}`}>Back to repository</Link>
        <h1>Dependencies</h1>
      </header>
      {graph?.nodes.length ? (
        <ReactFlow nodes={graph.nodes} edges={graph.edges} fitView>
          <Background /><Controls /><MiniMap />
        </ReactFlow>
      ) : <p className="p-4">{error || (graph ? 'No indexed files.' : 'Loading dependencies…')}</p>}
    </main>
  )
}
