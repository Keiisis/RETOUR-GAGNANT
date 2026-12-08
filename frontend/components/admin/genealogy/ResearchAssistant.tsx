'use client';

import { RESEARCH_RESOURCES } from '@/lib/genealogy/resources';
import { Alert } from '@/lib/genealogy/types';
import { MagnifyingGlass as Search, Globe, Books as Library, Compass, ArrowUpRight } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

interface ResearchAssistantProps {
  hints: Alert[];
}

export default function ResearchAssistant({ hints }: ResearchAssistantProps) {
  
  const getResourceIcon = (category: string) => {
    switch (category) {
      case 'archives': return Library;
      case 'database': return Globe;
      case 'association': return Compass;
      default: return Search;
    }
  };

  return (
    <div className="bg-panel-surface  border border-panel-border p-6 rounded-[2rem] space-y-5">
      {/* Title */}
      <div className="flex items-center gap-2 border-b border-panel-border pb-3">
        <Search size={16} className="text-panel-accent" />
        <h3 className="text-sm font-medium text-panel-heading   font-heading">
          Assistant de Recherche
        </h3>
      </div>

      {/* Dynamic Hints Section */}
      {hints.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-panel-muted  ">
            Recommandations IA
          </p>
          {hints.map((h, i) => (
            <div 
              key={i} 
              className="bg-panel-surface border border-panel-border p-3.5 rounded-xl flex items-start gap-2.5"
            >
              <span className="text-base shrink-0 select-none"></span>
              <p className="text-xs text-panel-muted font-medium leading-relaxed">
                {h.message}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Resources list */}
      <div className="space-y-3 pt-2">
        <p className="text-xs font-medium text-panel-muted  ">
          Registres & Archives Utiles
        </p>
        
        <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1 scrollbar-premium">
          {RESEARCH_RESOURCES.map((r) => {
            const Icon = getResourceIcon(r.category);
            return (
              <a
                key={r.name}
                href={r.url}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  "flex items-start gap-3 p-3 rounded-xl border border-panel-border bg-panel-surface",
                  "hover:bg-panel-hover hover:border-panel-border-strong group transition-colors duration-300"
                )}
              >
                <div className="w-8 h-8 rounded-xl bg-panel-badge flex items-center justify-center text-panel-muted group-hover:bg-panel-hover group-hover:text-panel-accent transition-colors flex-shrink-0 mt-0.5">
                  <Icon size={14} />
                </div>
                
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="text-xs font-medium text-panel-heading truncate group-hover:text-panel-accent transition-colors">
                      {r.name}
                    </span>
                    <ArrowUpRight size={10} className="text-panel-faint group-hover:text-panel-heading transition-colors shrink-0" />
                  </div>
                  <p className="text-xs text-panel-muted font-medium truncate mt-0.5">
                    {r.description}
                  </p>
                </div>
              </a>
            );
          })}
        </div>
      </div>
    </div>
  );
}
