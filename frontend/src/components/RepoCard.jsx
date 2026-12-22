import { Link } from 'react-router-dom'
import { Github, Archive, Trash2, FileCode2, ExternalLink } from 'lucide-react'
import StatusBadge from './StatusBadge'

const LANG_COLOURS = {
  javascript: 'text-yellow-400 bg-yellow-400/10 border-yellow-400/20',
  python:     'text-blue-400   bg-blue-400/10   border-blue-400/20',
  unknown:    'text-slate-400  bg-slate-400/10  border-slate-400/20',
}

export default function RepoCard({ repo, onDelete }) {
  const handleDelete = (e) => {
    e.preventDefault()
    if (window.confirm(`Delete "${repo.name}"? This cannot be undone.`)) {
      onDelete(repo._id)
    }
  }

  return (
    <Link
      to={`/repositories/${repo._id}`}
      className="card p-5 flex flex-col gap-3 hover:border-accent-blue/40 hover:bg-navy-700/50 hover:shadow-lg hover:shadow-accent-blue/5 transition-all duration-200 group"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {repo.source === 'github'
            ? <Github className="w-4 h-4 text-slate-400 shrink-0" />
            : <Archive className="w-4 h-4 text-slate-400 shrink-0" />}
          <span className="font-semibold text-slate-100 truncate group-hover:text-white">
            {repo.name}
          </span>
        </div>
        <button
          onClick={handleDelete}
          className="shrink-0 p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-400/10 transition-colors"
          aria-label="Delete repository"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Description */}
      {repo.description && (
        <p className="text-sm text-slate-400 line-clamp-2 leading-relaxed">
          {repo.description}
        </p>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 mt-auto pt-1">
        <div className="flex items-center gap-2 flex-wrap">
          <StatusBadge status={repo.indexStatus} />
          {repo.languages?.map((lang) => (
            <span
              key={lang}
              className={`text-xs px-2 py-0.5 rounded-full border ${LANG_COLOURS[lang] || LANG_COLOURS.unknown}`}
            >
              {lang}
            </span>
          ))}
        </div>
        <div className="flex items-center gap-1 text-xs text-slate-500 shrink-0">
          <FileCode2 className="w-3 h-3" />
          {repo.fileCount} files {repo.chunkCount != null && <span> &bull; {repo.chunkCount} chunks</span>}
        </div>
      </div>

      {repo.githubUrl && (
        <a
          href={repo.githubUrl}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1 text-xs text-slate-500 hover:text-accent-cyan transition-colors w-fit"
        >
          <ExternalLink className="w-3 h-3" />
          {repo.githubUrl.replace('https://github.com/', '')}
        </a>
      )}
    </Link>
  )
}
