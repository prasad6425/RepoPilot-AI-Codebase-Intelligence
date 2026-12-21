import { useState, useEffect, useCallback, useRef } from 'react'
import {
  createChatSession,
  listChatSessions,
  deleteChatSession,
  getChatMessages,
  sendMessage,
} from '../services/chatService'

export default function useChat(repositoryId) {
  const [sessions,        setSessions]        = useState([])
  const [activeSessionId, setActiveSessionId] = useState(null)
  const [messages,        setMessages]        = useState([])
  const [sessionsLoading, setSessionsLoading] = useState(true)
  const [sending,         setSending]         = useState(false)
  const [error,           setError]           = useState(null)
  const abortRef = useRef(false)

  // Load sessions for this repo
  useEffect(() => {
    if (!repositoryId) return
    abortRef.current = false
    setSessionsLoading(true)
    listChatSessions(repositoryId)
      .then((data) => { if (!abortRef.current) setSessions(data) })
      .catch((err) => { if (!abortRef.current) setError(err.message) })
      .finally(() => { if (!abortRef.current) setSessionsLoading(false) })
    return () => { abortRef.current = true }
  }, [repositoryId])

  // Load messages when active session changes
  useEffect(() => {
    if (!activeSessionId) { setMessages([]); return }
    getChatMessages(activeSessionId)
      .then(setMessages)
      .catch((err) => setError(err.message))
  }, [activeSessionId])

  const newSession = useCallback(async () => {
    setError(null)
    const session = await createChatSession(repositoryId)
    setSessions((prev) => [session, ...prev])
    setActiveSessionId(session._id)
    setMessages([])
    return session
  }, [repositoryId])

  const selectSession = useCallback((id) => {
    setActiveSessionId(id)
    setError(null)
  }, [])

  const removeSession = useCallback(async (id) => {
    await deleteChatSession(id)
    setSessions((prev) => prev.filter((s) => s._id !== id))
    if (activeSessionId === id) {
      setActiveSessionId(null)
      setMessages([])
    }
  }, [activeSessionId])

  const ask = useCallback(async (question) => {
    if (!activeSessionId || sending) return
    setError(null)
    setSending(true)

    // Optimistic user message
    const optimistic = { _id: `opt-${Date.now()}`, role: 'user', content: question, citations: [] }
    setMessages((prev) => [...prev, optimistic])

    try {
      const { message, degraded } = await sendMessage(activeSessionId, question)
      // Replace optimistic + append assistant reply
      setMessages((prev) => [
        ...prev.filter((m) => m._id !== optimistic._id),
        { _id: `user-${Date.now()}`, role: 'user', content: question, citations: [] },
        { ...message, degraded },
      ])
      // Update session title in list
      setSessions((prev) =>
        prev.map((s) =>
          s._id === activeSessionId && s.title === 'New chat'
            ? { ...s, title: question.slice(0, 80) }
            : s
        )
      )
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m._id !== optimistic._id))
      setError(err.message)
    } finally {
      setSending(false)
    }
  }, [activeSessionId, sending])

  return {
    sessions, activeSessionId, messages,
    sessionsLoading, sending, error,
    newSession, selectSession, removeSession, ask,
  }
}
