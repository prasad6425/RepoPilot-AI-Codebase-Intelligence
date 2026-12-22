import { useState } from 'react'
import {
  ChevronRight, ChevronDown,
  Folder, FolderOpen,
  FileCode2, FileText, File,
} from 'lucide-react'

const LANG_ICON = {
  javascript: FileCode2,
  python:     FileCode2,
  unknown:    FileText,
}

function FileIcon({ language }) {
  const Icon = LANG_ICON[language] || File
  return <Icon className="w-3.5 h-3.5 shrink-0" />
}

function TreeNode({ name, node, depth, onSelect, activePath }) {
  const [open, setOpen] = useState(depth < 2)

  if (node.__type === 'file') {
    const isActive = activePath === node.filePath
    return (
      <button
        onClick={() => onSelect(node.filePath)}
        className={`w-full flex items-center gap-1.5 px-2 py-1.5 rounded-md text-left text-xs transition-colors ${
          isActive
            ? 'bg-accent-blue/20 text-accent-cyan'
            : 'text-slate-400 hover:text-slate-200 hover:bg-navy-700/50'
        }`}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
        title={node.filePath}
      >
        <FileIcon language={node.language} />
        <span className="truncate">{name}</span>
      </button>
    )
  }

  // Directory node
  const children = node.__children
  return (
    <div>
      <button
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-md text-left text-xs text-slate-400 hover:text-slate-200 hover:bg-navy-700/50 transition-colors"
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
      >
        {open
          ? <ChevronDown className="w-3 h-3 shrink-0" />
          : <ChevronRight className="w-3 h-3 shrink-0" />}
        {open
          ? <FolderOpen className="w-3.5 h-3.5 shrink-0 text-accent-cyan/70" />
          : <Folder     className="w-3.5 h-3.5 shrink-0 text-slate-400" />}
        <span className="truncate font-medium">{name}</span>
      </button>
      {open && (
        <div>
          {Object.entries(children)
            .sort(([, a], [, b]) => {
              // Directories first, then files, both alphabetical
              if (a.__type !== b.__type) return a.__type === 'dir' ? -1 : 1
              return 0
            })
            .map(([childName, childNode]) => (
              <TreeNode
                key={childName}
                name={childName}
                node={childNode}
                depth={depth + 1}
                onSelect={onSelect}
                activePath={activePath}
              />
            ))}
        </div>
      )}
    </div>
  )
}

export default function FileTree({ tree, onSelect, activePath }) {
  if (!tree || Object.keys(tree).length === 0) {
    return <p className="text-xs text-slate-400 px-3 py-4">No files found</p>
  }

  return (
    <div className="overflow-y-auto">
      {Object.entries(tree)
        .sort(([, a], [, b]) => {
          if (a.__type !== b.__type) return a.__type === 'dir' ? -1 : 1
          return 0
        })
        .map(([name, node]) => (
          <TreeNode
            key={name}
            name={name}
            node={node}
            depth={0}
            onSelect={onSelect}
            activePath={activePath}
          />
        ))}
    </div>
  )
}
