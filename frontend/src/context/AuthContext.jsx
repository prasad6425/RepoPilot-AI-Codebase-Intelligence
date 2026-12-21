import { createContext, useContext, useState, useEffect } from 'react'
import { registerUser, loginUser, logoutUser, fetchMe } from '../services/authService'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser]       = useState(null)
  const [loading, setLoading] = useState(true) // true while rehydrating

  // On mount, check if a valid session cookie already exists
  useEffect(() => {
    fetchMe()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false))
  }, [])

  const register = async (data) => {
    const user = await registerUser(data)
    setUser(user)
  }

  const login = async (data) => {
    const user = await loginUser(data)
    setUser(user)
  }

  const logout = async () => {
    await logoutUser()
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, register, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext)
