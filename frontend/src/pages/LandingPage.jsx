import { Link } from 'react-router-dom'
import {
  GitBranch,
  Search,
  Cpu,
  FileCode2,
  GitMerge,
  Zap,
  ArrowRight,
  Github,
} from 'lucide-react'

const FEATURES = [
  {
    icon: GitBranch,
    title: 'Repository Import',
    description: 'Import any public GitHub repository by URL or upload a ZIP archive in seconds.',
    accent: 'text-accent-blue',
    glow: 'group-hover:shadow-blue-500/20',
  },
  {
    icon: Search,
    title: 'Hybrid Search',
    description: 'BM25 keyword search combined with vector embeddings for precise, context-aware results.',
    accent: 'text-accent-cyan',
    glow: 'group-hover:shadow-cyan-500/20',
  },
  {
    icon: Cpu,
    title: 'AI Code Analysis',
    description: 'Ask questions about your codebase in plain English and get accurate, cited answers.',
    accent: 'text-accent-purple',
    glow: 'group-hover:shadow-purple-500/20',
  },
  {
    icon: FileCode2,
    title: 'Monaco Editor',
    description: 'Browse and read files with full syntax highlighting powered by VS Code\'s editor engine.',
    accent: 'text-accent-blue',
    glow: 'group-hover:shadow-blue-500/20',
  },
  {
    icon: GitMerge,
    title: 'Dependency Graph',
    description: 'Visualise module relationships and call graphs as interactive React Flow diagrams.',
    accent: 'text-accent-cyan',
    glow: 'group-hover:shadow-cyan-500/20',
  },
  {
    icon: Zap,
    title: 'Instant Indexing',
    description: 'Background jobs parse and index your entire codebase so search is always up to date.',
    accent: 'text-accent-purple',
    glow: 'group-hover:shadow-purple-500/20',
  },
]

const STEPS = [
  { number: '01', title: 'Import a repository', description: 'Paste a GitHub URL or upload a ZIP file.' },
  { number: '02', title: 'Automatic indexing',  description: 'RepoPilot parses, chunks, and embeds every file.' },
  { number: '03', title: 'Explore and ask',     description: 'Search, browse, and chat with your codebase.' },
]

export default function LandingPage() {
  return (
    <>
      {/* ── Hero ─────────────────────────────────────────────────── */}
      <section className="relative min-h-screen flex items-center justify-center overflow-hidden px-6">
        {/* Background glow blobs */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-accent-blue/10 rounded-full blur-3xl" />
          <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-accent-purple/10 rounded-full blur-3xl" />
        </div>

        <div className="relative max-w-4xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 bg-navy-800 border border-navy-600 text-slate-400 text-xs font-medium px-4 py-2 rounded-full mb-8">
            <span className="w-1.5 h-1.5 rounded-full bg-accent-cyan animate-pulse" />
            AI-Powered Codebase Intelligence
          </div>

          <h1 className="text-5xl md:text-7xl font-bold tracking-tight mb-6 leading-tight">
            Understand any{' '}
            <span className="gradient-text">codebase</span>
            <br />instantly
          </h1>

          <p className="text-lg md:text-xl text-slate-400 max-w-2xl mx-auto mb-10 leading-relaxed">
            Import a GitHub repository, then explore, search, and ask questions
            about the code using AI — without reading every file yourself.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              to="/register"
              className="flex items-center gap-2 bg-accent-blue hover:bg-blue-500 transition-colors text-white font-semibold px-8 py-3.5 rounded-xl glow-blue"
            >
              Get started free <ArrowRight className="w-4 h-4" />
            </Link>
            <a
              href="https://github.com"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 bg-navy-800 hover:bg-navy-700 border border-navy-600 transition-colors text-slate-300 font-medium px-8 py-3.5 rounded-xl"
            >
              <Github className="w-4 h-4" /> View on GitHub
            </a>
          </div>

          {/* Mock terminal card */}
          <div className="mt-16 card p-4 text-left max-w-2xl mx-auto glow-blue">
            <div className="flex items-center gap-1.5 mb-3">
              <span className="w-3 h-3 rounded-full bg-red-500/70" />
              <span className="w-3 h-3 rounded-full bg-yellow-500/70" />
              <span className="w-3 h-3 rounded-full bg-green-500/70" />
              <span className="ml-3 text-xs text-slate-500 font-mono">repopilot ~ search</span>
            </div>
            <div className="font-mono text-sm space-y-1.5">
              <p><span className="text-accent-cyan">$</span> <span className="text-slate-300">ask "Where is the authentication logic?"</span></p>
              <p className="text-slate-500">Searching 1,243 files across 3 modules…</p>
              <p className="text-accent-blue">→ src/middleware/authMiddleware.js:12</p>
              <p className="text-accent-blue">→ src/controllers/authController.js:34</p>
              <p className="text-accent-blue">→ src/services/tokenService.js:8</p>
              <p className="text-slate-400 mt-2">JWT verification happens in <span className="text-accent-cyan">verifyToken()</span> before every protected route.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Features ─────────────────────────────────────────────── */}
      <section id="features" className="py-24 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              Everything you need to <span className="gradient-text">navigate code</span>
            </h2>
            <p className="text-slate-400 max-w-xl mx-auto">
              A complete platform for understanding unfamiliar codebases, onboarding faster, and answering code questions at scale.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURES.map(({ icon: Icon, title, description, accent, glow }) => (
              <div
                key={title}
                className={`group card p-6 hover:border-navy-500 transition-all duration-300 hover:shadow-xl ${glow}`}
              >
                <div className={`${accent} mb-4`}>
                  <Icon className="w-6 h-6" />
                </div>
                <h3 className="font-semibold text-slate-100 mb-2">{title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────────── */}
      <section id="how-it-works" className="py-24 px-6 bg-navy-900/50">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              Up and running in <span className="gradient-text">three steps</span>
            </h2>
          </div>

          <div className="flex flex-col md:flex-row gap-8">
            {STEPS.map(({ number, title, description }, i) => (
              <div key={number} className="flex-1 flex flex-col items-center text-center">
                <div className="w-12 h-12 rounded-2xl bg-navy-800 border border-navy-600 flex items-center justify-center font-mono text-sm font-bold text-accent-cyan mb-4">
                  {number}
                </div>
                {i < STEPS.length - 1 && (
                  <div className="hidden md:block absolute translate-x-32 translate-y-6 w-16 h-px bg-navy-600" />
                )}
                <h3 className="font-semibold text-slate-100 mb-2">{title}</h3>
                <p className="text-sm text-slate-400">{description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────────── */}
      <section className="py-24 px-6">
        <div className="max-w-2xl mx-auto text-center card p-12">
          <h2 className="text-3xl font-bold mb-4">
            Ready to explore your <span className="gradient-text">codebase?</span>
          </h2>
          <p className="text-slate-400 mb-8">
            Import your first repository for free. No credit card required.
          </p>
          <Link
            to="/register"
            className="inline-flex items-center gap-2 bg-accent-blue hover:bg-blue-500 transition-colors text-white font-semibold px-8 py-3.5 rounded-xl glow-blue"
          >
            Get started free <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      {/* ── Footer ───────────────────────────────────────────────── */}
      <footer className="border-t border-navy-700 py-8 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500">
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-accent-cyan" />
            <span className="font-medium text-slate-400">RepoPilot</span>
          </div>
          <p>© {new Date().getFullYear()} RepoPilot. All rights reserved.</p>
        </div>
      </footer>
    </>
  )
}
