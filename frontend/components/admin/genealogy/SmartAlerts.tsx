'use client';

import { Alert } from '@/lib/genealogy/types';
import { WarningCircle as AlertCircle, Warning as AlertTriangle, CheckCircle, Info, CaretRight as ChevronRight } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

const levelStyles: Record<string, { bg: string; border: string; text: string; icon: any }> = {
  error: { 
    bg: 'bg-panel-badge', 
    border: 'border-panel-border hover:border-panel-border', 
    text: 'text-panel-retard', 
    icon: AlertCircle 
  },
  warning: { 
    bg: 'bg-panel-badge', 
    border: 'border-panel-border-strong hover:border-panel-border-strong', 
    text: 'text-panel-accent', 
    icon: AlertTriangle 
  },
  success: { 
    bg: 'bg-panel-badge', 
    border: 'border-panel-border-strong hover:border-panel-border-strong', 
    text: 'text-panel-accent', 
    icon: CheckCircle 
  },
  info: { 
    bg: 'bg-panel-badge', 
    border: 'border-panel-border hover:border-panel-border', 
    text: 'text-panel-muted', 
    icon: Info 
  },
};

interface SmartAlertsProps {
  alerts: Alert[];
  title?: string;
  onAlertClick?: (role?: string) => void;
}

export default function SmartAlerts({ 
  alerts, 
  title = 'Actions prioritaires',
  onAlertClick 
}: SmartAlertsProps) {
  if (!alerts.length) return null;

  return (
    <div className="bg-panel-surface  border border-panel-border p-5 rounded-[2rem] space-y-4">
      {/* Title */}
      <div className="flex items-center justify-between border-b border-panel-border pb-3">
        <h3 className="text-xs font-medium text-panel-heading   font-heading">
          {title}
        </h3>
        <span className="bg-panel-badge border border-panel-border text-xs font-mono font-medium text-panel-muted px-2 py-0.5 rounded-full">
          {alerts.length} ALERTES
        </span>
      </div>

      {/* Alerts list */}
      <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1 scrollbar-premium">
        {alerts.map((a, i) => {
          const s = levelStyles[a.level] || levelStyles.info;
          const Icon = s.icon;
          
          return (
            <div
              key={i}
              onClick={() => a.relatedRole && onAlertClick?.(a.relatedRole)}
              className={cn(
                "flex items-start justify-between gap-3 p-3.5 rounded-xl border transition-colors duration-300",
                s.bg,
                s.border,
                a.relatedRole ? "cursor-pointer group" : ""
              )}
            >
              <div className="flex items-start gap-2.5">
                <Icon size={14} className={cn("mt-0.5 shrink-0", s.text)} />
                <p className="text-xs font-medium text-panel-muted leading-relaxed">
                  {a.message}
                </p>
              </div>

              {a.relatedRole && (
                <ChevronRight 
                  size={12} 
                  className="text-panel-faint group-hover:text-panel-heading transition-colors shrink-0 mt-0.5" 
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
