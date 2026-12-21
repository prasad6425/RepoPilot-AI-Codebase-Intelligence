import { useState, useEffect, useCallback } from 'react'
import {
  getRepository,
  getRepoTree,
  searchRepoFiles,
  getFileContent,
} from '../services/repositoryService'

export default function useRepository(id) {
  const [repo,        setRepo]        = useState(null)
  const [tree,        setTree]        = useState(null)
  const [activeFile,  setActiveFile]  = useState(null)   // { filePath, language, content }
  const [searchResults, setSearchResults] = useState(null) // null = not searching
  const [loading,     setLoading]     = useState(true)
  const [fileLoading, setFileLoading] = useState(false)
  const [error,       setError]       = useState(null)

  useEffect(() => {
    if (!id) return
    let cancelled = false
    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        const [repoData, treeData] = await Promise.all([
          getRepository(id),
          getRepoTree(id),
        ])
        if (!cancelled) { setRepo(repoData); setTree(treeData) }
      } catch (err) {
        if (!cancelled) setError(err.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [id])

  const openFile = useCallback(async (filePath) => {
    setFileLoading(true)
    try {
      const data = await getFileContent(id, filePath)
      setActiveFile(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setFileLoading(false)
    }
  }, [id])

  const search = useCallback(async (q, lang) => {
    if (!q && !lang) { setSearchResults(null); return }
    try {
      const results = await searchRepoFiles(id, q, lang)
      setSearchResults(results)
    } catch (err) {
      setError(err.message)
    }
  }, [id])

  const clearSearch = () => setSearchResults(null)

  return {
    repo, tree, activeFile, searchResults,
    loading, fileLoading, error,
    openFile, search, clearSearch,
  }
}
