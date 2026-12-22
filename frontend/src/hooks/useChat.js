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

  const created = useRef(null)
  // Load messages when active session changes
  useEffect(() => {
    if (!activeSessionId) { setMessages([]); return }
    if(created.current===activeSessionId){created.current=null;return}
    let current=true
    getChatMessages(activeSessionId)
      .then(data => {if(current)setMessages(data)})
      .catch(err => {if(current)setError(err.message)})
    return ()=>{current=false}
  }, [activeSessionId])

  const newSession = useCallback(async () => {
    setError(null)
    let session
    try {session = await createChatSession(repositoryId)}
    catch(err){setError(err.message);return null}
    created.current=session._id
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
    try {await deleteChatSession(id)} catch(err){setError(err.message);return}
    setSessions((prev) => prev.filter((s) => s._id !== id))
    if (activeSessionId === id) {
      setActiveSessionId(null)
      setMessages([])
    }
  }, [activeSessionId])

  const ask = useCallback(async (question) => {
    if (sending) return
    setError(null)
    setSending(true)

    // Optimistic user message
    const optimistic = { _id: `opt-${Date.now()}`, role: 'user', content: question, citations: [] }
    setMessages((prev) => [...prev, optimistic])

    try {
      const sessionId = activeSessionId || (await newSession())?._id
      if(!sessionId){setMessages([]);return}
      if(!activeSessionId)setMessages([optimistic])
      const { message, degraded } = await sendMessage(sessionId, question)
      // Replace optimistic + append assistant reply
      setMessages((prev) => [
        ...prev.filter((m) => m._id !== optimistic._id),
        { _id: `user-${Date.now()}`, role: 'user', content: question, citations: [] },
        { ...message, degraded },
      ])
      // Update session title in list
      setSessions((prev) =>
        prev.map((s) =>
          s._id === sessionId && s.title === 'New chat'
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
  }, [activeSessionId, sending, newSession])

  return {
    sessions, activeSessionId, messages,
    sessionsLoading, sending, error,
    newSession, selectSession, removeSession, ask,
  }
}
