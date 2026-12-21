import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { AuthProvider }  from './context/AuthContext'
import MainLayout        from './layouts/MainLayout'
import ProtectedRoute    from './components/ProtectedRoute'
import LandingPage       from './pages/LandingPage'
import LoginPage         from './pages/LoginPage'
import RegisterPage      from './pages/RegisterPage'
import DashboardPage     from './pages/DashboardPage'
import RepoPage          from './pages/RepoPage'
import DependencyPage    from './pages/DependencyPage'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Public */}
          <Route element={<MainLayout />}>
            <Route index             element={<LandingPage />}  />
            <Route path="login"      element={<LoginPage />}    />
            <Route path="register"   element={<RegisterPage />} />
          </Route>

          {/* Protected */}
          <Route element={<ProtectedRoute />}>
            {/* Dashboard uses the shared Navbar layout */}
            <Route element={<MainLayout />}>
              <Route path="dashboard" element={<DashboardPage />} />
            </Route>
            {/* Repo explorer and dependency graph are full-screen — no Navbar */}
            <Route path="repositories/:id"              element={<RepoPage />} />
            <Route path="repositories/:id/dependencies" element={<DependencyPage />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
