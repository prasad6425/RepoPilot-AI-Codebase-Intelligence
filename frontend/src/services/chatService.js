import api from './api'

export const createChatSession  = (repositoryId, title) =>
  api.post('/chat/sessions', { repositoryId, title }).then((r) => r.data)

export const listChatSessions   = (repositoryId) =>
  api.get('/chat/sessions', { params: { repositoryId } }).then((r) => r.data)

export const deleteChatSession  = (sessionId) =>
  api.delete(`/chat/sessions/${sessionId}`).then((r) => r.data)

export const getChatMessages    = (sessionId) =>
  api.get(`/chat/sessions/${sessionId}/messages`).then((r) => r.data)

export const sendMessage        = (sessionId, question) =>
  api.post(`/chat/sessions/${sessionId}/messages`, { question }).then((r) => r.data)
