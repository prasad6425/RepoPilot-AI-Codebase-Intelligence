import api from './api'

export const listRepositories  = ()          => api.get('/repositories').then((r) => r.data)
export const getRepository     = (id)        => api.get(`/repositories/${id}`).then((r) => r.data)
export const deleteRepository  = (id)        => api.delete(`/repositories/${id}`).then((r) => r.data)
export const getRepoTree       = (id)        => api.get(`/repositories/${id}/tree`).then((r) => r.data)
export const searchRepoFiles   = (id, q, lang) => {
  const params = {}
  if (q)    params.q        = q
  if (lang) params.language = lang
  return api.get(`/repositories/${id}/files`, { params }).then((r) => r.data)
}
export const getFileContent    = (id, path)  =>
  api.get(`/repositories/${id}/files/content`, { params: { path } }).then((r) => r.data)

export const importGithubRepo  = (url)       =>
  api.post('/repositories/github', { url }).then((r) => r.data)

export const uploadZipRepo     = (file)      => {
  const form = new FormData()
  form.append('archive', file)
  return api.post('/repositories/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }).then((r) => r.data)
}

export const getRepoDependencies = (id) =>
  api.get(`/repositories/${id}/dependencies`).then((r) => r.data)
