import { useState } from 'react'
import { Plus, Github, FileArchive, Loader2, AlertCircle, LayoutGrid } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import useRepositories from '../hooks/useRepositories'
import RepoCard from '../components/RepoCard'
import ImportGithubDialog from '../components/ImportGithubDialog'
import ImportZipDialog from '../components/ImportZipDialog'

function SkeletonCard() {
  return (
    <div className="card p-5 flex flex-col gap-3 animate-pulse">
      <div className="flex items-center gap-2">
        <div className="w-4 h-4 rounded bg-navy-600" />
        <div className="h-4 w-32 rounded bg-navy-600" />
      </div>
      <div className="h-3 w-full rounded bg-navy-700" />
      <div className="h-3 w-2/3 rounded bg-navy-700" />
      <div className="flex gap-2 mt-1">
        <div className="h-5 w-16 rounded-full bg-navy-600" />
        <div className="h-5 w-20 rounded-full bg-navy-600" />
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const { user } = useAuth()
  const { repos, loading, error, importGithub, uploadZip, remove } = useRepositories()
  const [dialog, setDialog] = useState(null) // 'github' | 'zip' | null

  return (
    <div className="max-w-7xl mx-auto px-6 pt-24 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-slate-100">
            Welcome back, {user?.name}
          </h1>
          <p className="text-slate-400 mt-0.5 text-sm">
            {repos.length > 0
              ? `${repos.length} repositor${repos.length === 1 ? 'y' : 'ies'} imported`
              : 'Import your first repository to get started'}
          </p>
        </div>

        {/* Import buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setDialog('github')}
            className="flex items-center gap-2 bg-navy-800 hover:bg-navy-700 border border-navy-600 hover:border-navy-500 transition-colors text-slate-300 text-sm font-medium px-4 py-2.5 rounded-xl"
          >
            <Github className="w-4 h-4" /> GitHub
          </button>
          <button
            onClick={() => setDialog('zip')}
            className="flex items-center gap-2 bg-accent-blue hover:bg-blue-500 transition-colors text-white text-sm font-medium px-4 py-2.5 rounded-xl"
          >
            <Plus className="w-4 h-4" /> Upload ZIP
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="mb-6 flex items-center gap-3 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Loading skeletons */}
      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(3)].map((_, i) => <SkeletonCard key={i} />)}
        </div>
      )}

      {/* Empty state */}
      {!loading && repos.length === 0 && (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="w-16 h-16 rounded-2xl bg-navy-800 border border-navy-600 flex items-center justify-center mb-4">
            <LayoutGrid className="w-7 h-7 text-slate-500" />
          </div>
          <h2 className="text-lg font-semibold text-slate-300 mb-2">No repositories yet</h2>
          <p className="text-slate-500 text-sm max-w-xs mb-6">
            Import a public GitHub repository or upload a ZIP archive to start exploring.
          </p>
          <div className="flex gap-3">
            <button
              onClick={() => setDialog('github')}
              className="flex items-center gap-2 bg-navy-800 hover:bg-navy-700 border border-navy-600 transition-colors text-slate-300 text-sm px-4 py-2.5 rounded-xl"
            >
              <Github className="w-4 h-4" /> Import GitHub repo
            </button>
            <button
              onClick={() => setDialog('zip')}
              className="flex items-center gap-2 bg-accent-blue hover:bg-blue-500 transition-colors text-white text-sm px-4 py-2.5 rounded-xl"
            >
              <FileArchive className="w-4 h-4" /> Upload ZIP
            </button>
          </div>
        </div>
      )}

      {/* Repository grid */}
      {!loading && repos.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {repos.map((repo, i) => (
            <div key={repo._id} className="animate-fade-in" style={{ animationDelay: `${i * 40}ms` }}>
              <RepoCard repo={repo} onDelete={remove} />
            </div>
          ))}
        </div>
      )}

      {/* Dialogs */}
      {dialog === 'github' && (
        <ImportGithubDialog
          onImport={importGithub}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'zip' && (
        <ImportZipDialog
          onUpload={uploadZip}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}
