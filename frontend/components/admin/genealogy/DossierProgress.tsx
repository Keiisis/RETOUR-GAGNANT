'use client';

import { DossierReport } from '@/lib/genealogy/types';
import { DOSSIER_LABELS } from '@/lib/genealogy/requirements';
import { FileText, CheckCircle } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

interface DossierProgressProps {
  report: DossierReport;
}

export default function DossierProgress({ report }: DossierProgressProps) {
  const isComplete = report.progress === 100;
  
  // Custom theme colors
  const colorClass = isComplete 
    ? 'text-panel-accent' 
    : report.progress >= 50 
      ? 'text-panel-accent' 
      : 'text-panel-retard';

  const barColorClass = isComplete
    ? 'bg-panel-action'
    : report.progress >= 50
      ? 'bg-panel-action'
      : 'bg-[var(--panel-danger)]';

  const glowStyle = isComplete
    ? ''
    : report.progress >= 50
      ? ''
      : '';

  return (
    <div className="bg-panel-surface  border border-panel-border rounded-xl p-5 space-y-4">
      {/* Title & percentage */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileText size={16} className="text-panel-muted" />
          <h3 className="text-xs font-medium  text-panel-heading  font-heading">
            {DOSSIER_LABELS[report.dossierType]}
          </h3>
        </div>
        
        <div className="flex items-center gap-1">
          {isComplete && <CheckCircle size={14} className="text-panel-accent animate-bounce" />}
          <span className={cn("text-sm font-medium font-mono tracking-tight", colorClass)}>
            {report.progress}&#8239;%
          </span>
        </div>
      </div>

      {/* Progress Track */}
      <div className="relative w-full bg-panel-badge h-2 rounded-full overflow-hidden">
        <div 
          className={cn("h-full rounded-full transition-colors duration-700 ease-out", barColorClass, glowStyle)}
          style={{ width: `${report.progress}%` }} 
        />
      </div>

      {/* Summary stats */}
      <div className="flex items-center justify-between text-xs text-panel-muted font-medium  ">
        <span>
          {report.totalFulfilled} / {report.totalRequired} documents validés
        </span>
        <span className="font-mono text-panel-faint">
          {Math.round(report.progress)}% COMPLÉTÉ
        </span>
      </div>
    </div>
  );
}
