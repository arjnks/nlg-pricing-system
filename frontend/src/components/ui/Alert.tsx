import React from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

export type AlertTone = 'ok' | 'warn' | 'err' | 'info'

interface AlertProps {
  tone: AlertTone
  children: React.ReactNode
  className?: string
  onDismiss?: () => void
}

const META: Record<AlertTone, { cls: string; role: 'alert' | 'status'; live: 'assertive' | 'polite'; Icon: typeof Info; iconCls: string }> = {
  ok: { cls: 'alert-ok', role: 'status', live: 'polite', Icon: CheckCircle2, iconCls: 'text-status-okSolid' },
  warn: { cls: 'alert-warn', role: 'status', live: 'polite', Icon: AlertTriangle, iconCls: 'text-status-warnSolid' },
  err: { cls: 'alert-err', role: 'alert', live: 'assertive', Icon: AlertCircle, iconCls: 'text-status-errSolid' },
  info: { cls: 'alert-info', role: 'status', live: 'polite', Icon: Info, iconCls: 'text-status-infoSolid' },
}

export function Alert({ tone, children, className = '', onDismiss }: AlertProps) {
  const { cls, role, live, Icon, iconCls } = META[tone]
  return (
    <div
      role={role}
      aria-live={live}
      className={`${cls} flex items-start gap-2.5 ${className}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconCls}`} aria-hidden="true" />
      <div className="min-w-0 flex-1 break-words">{children}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="shrink-0 rounded p-0.5 opacity-75 transition-opacity hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
