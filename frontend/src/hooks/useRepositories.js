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
