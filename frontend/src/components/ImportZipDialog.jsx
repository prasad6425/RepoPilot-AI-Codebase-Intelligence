import { useState, useRef } from 'react'
import { X, Upload, FileArchive, Loader2 } from 'lucide-react'

export default function ImportZipDialog({ onUpload, onClose }) {
  const [file,    setFile]    = useState(null)
  const [error,   setError]   = useState('')
  const [loading, setLoading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef(null)

  const pickFile = (f) => {
    if (!f) return
    if (!f.name.toLowerCase().endsWith('.zip')) {
      setError('Only ZIP archives are accepted')
      return
    }
    setError('')
    setFile(f)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    setDragging(false)
    pickFile(e.dataTransfer.files[0])
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!file) { setError('Please select a ZIP file'); return }
    setLoading(true)
    setError('')
    try {
      await onUpload(file)
      onClose()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="card w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <FileArchive className="w-5 h-5 text-slate-300" />
            <h2 className="font-semibold text-slate-100">Upload ZIP archive</h2>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Drop zone */}
          <div
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`cursor-pointer rounded-xl border-2 border-dashed p-8 flex flex-col items-center gap-3 transition-colors ${
              dragging
                ? 'border-accent-blue bg-accent-blue/5'
                : 'border-navy-600 hover:border-navy-500 hover:bg-navy-700/30'
            }`}
          >
            <Upload className={`w-8 h-8 ${dragging ? 'text-accent-blue' : 'text-slate-500'}`} />
            {file ? (
              <div className="text-center">
                <p className="text-sm font-medium text-slate-200">{file.name}</p>
                <p className="text-xs text-slate-500 mt-0.5">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
              </div>
            ) : (
              <div className="text-center">
                <p className="text-sm text-slate-400">Drop your ZIP here or <span className="text-accent-cyan">browse</span></p>
                <p className="text-xs text-slate-500 mt-0.5">Max 100 MB</p>
              </div>
            )}
            <input
              ref={inputRef}
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(e) => pickFile(e.target.files[0])}
            />
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-lg border border-navy-600 text-sm text-slate-400 hover:text-slate-200 hover:border-navy-500 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !file}
              className="flex-1 flex items-center justify-center gap-2 bg-accent-blue hover:bg-blue-500 disabled:opacity-60 disabled:cursor-not-allowed transition-colors text-white font-medium py-2.5 rounded-lg text-sm"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Uploading…' : 'Upload'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
