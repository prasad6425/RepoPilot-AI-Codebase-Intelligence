import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { GitBranch, Menu, X, LogOut, Loader2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

export default function Navbar() {
  const { user, logout }      = useAuth()
  const navigate              = useNavigate()
  const [scrolled, setScrolled] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', onScroll)
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const handleLogout = async () => {
    setLoggingOut(true)
    await logout()
    setLoggingOut(false)
    navigate('/')
  }

  return (
    <header
      className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ${
        scrolled
          ? 'bg-navy-900/90 backdrop-blur-md border-b border-navy-700'
          : 'bg-transparent'
      }`}
    >
      <nav className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
        {/* Brand */}
        <Link to="/" className="flex items-center gap-2 font-semibold text-lg">
          <GitBranch className="w-5 h-5 text-accent-cyan" />
          <span className="gradient-text">RepoPilot</span>
        </Link>

        {/* Desktop links */}
        {!user && (
          <ul className="hidden md:flex items-center gap-8 text-sm text-slate-400">
            <li><a href="#features" className="hover:text-slate-100 transition-colors">Features</a></li>
            <li><a href="#how-it-works" className="hover:text-slate-100 transition-colors">How it works</a></li>
          </ul>
        )}

        {/* Desktop CTAs */}
        <div className="hidden md:flex items-center gap-3">
          {user ? (
            <>
              <span className="text-sm text-slate-400">{user.name}</span>
              <button
                onClick={handleLogout}
                disabled={loggingOut}
                className="flex items-center gap-1.5 text-sm text-slate-300 hover:text-white transition-colors px-3 py-2 rounded-lg hover:bg-navy-700 disabled:opacity-50"
              >
                {loggingOut
                  ? <Loader2 className="w-4 h-4 animate-spin" />
                  : <LogOut className="w-4 h-4" />}
                Logout
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="text-sm text-slate-300 hover:text-white transition-colors px-4 py-2">
                Sign in
              </Link>
              <Link to="/register" className="text-sm bg-accent-blue hover:bg-blue-500 transition-colors text-white font-medium px-4 py-2 rounded-lg">
                Get started
              </Link>
            </>
          )}
        </div>

        {/* Mobile toggle */}
        <button
          className="md:hidden text-slate-400 hover:text-white"
          onClick={() => setMenuOpen((o) => !o)}
          aria-label="Toggle menu"
        >
          {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </nav>

      {/* Mobile menu */}
      {menuOpen && (
        <div className="md:hidden bg-navy-900 border-b border-navy-700 px-6 pb-4 flex flex-col gap-4 text-sm">
          {user ? (
            <>
              <span className="text-slate-400">{user.name}</span>
              <button
                onClick={() => { setMenuOpen(false); handleLogout() }}
                className="text-left text-slate-400 hover:text-white flex items-center gap-2"
              >
                <LogOut className="w-4 h-4" /> Logout
              </button>
            </>
          ) : (
            <>
              <a href="#features" className="text-slate-400 hover:text-white" onClick={() => setMenuOpen(false)}>Features</a>
              <a href="#how-it-works" className="text-slate-400 hover:text-white" onClick={() => setMenuOpen(false)}>How it works</a>
              <Link to="/login" className="text-slate-400 hover:text-white" onClick={() => setMenuOpen(false)}>Sign in</Link>
              <Link to="/register" className="bg-accent-blue text-white text-center font-medium px-4 py-2 rounded-lg" onClick={() => setMenuOpen(false)}>
                Get started
              </Link>
            </>
          )}
        </div>
      )}
    </header>
  )
}
