import { Loader2, CheckCircle2, XCircle, Clock, Cpu } from 'lucide-react'

const CONFIG = {
  pending:    { label: 'Pending',    icon: Clock,         cls: 'text-slate-400  bg-slate-400/10  border-slate-400/20'  },
  queued:     { label: 'Queued',     icon: Clock,         cls: 'text-yellow-400 bg-yellow-400/10 border-yellow-400/20' },
  processing: { label: 'Indexing',   icon: Loader2,       cls: 'text-accent-cyan bg-accent-cyan/10 border-accent-cyan/20', spin: true },
  completed:  { label: 'Indexed',    icon: CheckCircle2,  cls: 'text-green-400  bg-green-400/10  border-green-400/20'  },
  failed:     { label: 'Failed',     icon: XCircle,       cls: 'text-red-400    bg-red-400/10    border-red-400/20'    },
}

export default function StatusBadge({ status }) {
  const cfg = CONFIG[status] || CONFIG.pending
  const Icon = cfg.icon
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${cfg.cls}`}>
      <Icon className={`w-3 h-3 ${cfg.spin ? 'animate-spin' : ''}`} />
      {cfg.label}
    </span>
  )
}
