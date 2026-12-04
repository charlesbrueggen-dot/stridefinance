// src/components/InsightsCard.jsx
// Renders the templated observations from src/lib/insights.js on the
// Dashboard. Purely presentational — the rules engine does all the work.
import { Link } from 'react-router-dom'
import { TrendingUp, AlertTriangle, Info } from 'lucide-react'

const TONE = {
  warning:  { Icon: AlertTriangle, color: 'var(--warning)',  bg: 'var(--warning-bg)' },
  positive: { Icon: TrendingUp,    color: 'var(--positive)', bg: 'var(--positive-bg)' },
  info:     { Icon: Info,          color: 'var(--info)',     bg: 'var(--info-bg)' },
}

export default function InsightsCard({ insights }) {
  if (!insights || insights.length === 0) return null
  return (
    <div className="card p-5 mb-6">
      <p className="font-black text-primary mb-3">Insights</p>
      <div>
        {insights.slice(0, 4).map(insight => {
          const { Icon, color } = TONE[insight.tone] || TONE.info
          return (
            <div key={insight.id} className="list-row justify-start items-start">
              <Icon size={16} className="flex-shrink-0 mt-0.5" style={{ color }} />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-primary">{insight.text}</p>
                {insight.starter && (
                  <Link to={`/coach?ask=${encodeURIComponent(insight.starter)}`}
                    className="see-all mt-1 inline-block">
                    Ask Coach about this
                  </Link>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
