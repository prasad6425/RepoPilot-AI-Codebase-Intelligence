import { useState, useEffect, useCallback } from 'react'
import {
  listRepositories,
  importGithubRepo,
  uploadZipRepo,
  deleteRepository,
} from '../services/repositoryService'

export default function useRepositories() {
  const [repos,   setRepos]   = useState([])
  const [loading, setLoading] = useState(true)
  const [error,   setError]   = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await listRepositories()
      setRepos(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!repos.some(repo => ['queued','processing'].includes(repo.indexStatus))) return
    let cancelled=false
    const timer=setTimeout(async()=>{
      try {
        const updated=await listRepositories()
        if(!cancelled) setRepos(updated)
      } catch(err){ if(!cancelled) setError(err.message) }
    },3000)
    return ()=>{cancelled=true; clearTimeout(timer)}
  }, [repos])

  const importGithub = async (url) => {
    const { repository } = await importGithubRepo(url)
    setRepos((prev) => [repository, ...prev])
    return repository
  }

  const uploadZip = async (file) => {
    const { repository } = await uploadZipRepo(file)
    setRepos((prev) => [repository, ...prev])
    return repository
  }

  const remove = async (id) => {
    await deleteRepository(id)
    setRepos((prev) => prev.filter((r) => r._id !== id))
  }

  return { repos, loading, error, reload: load, importGithub, uploadZip, remove }
}
