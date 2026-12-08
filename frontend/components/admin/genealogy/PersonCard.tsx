'use client';

import { Person } from '@/lib/genealogy/types';
import { getRoleLabel } from '@/lib/genealogy/requirements';
import { CheckCircle as CheckCircle2, Warning as AlertTriangle, WarningCircle as AlertCircle, Crown, MapPin, Calendar } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { useTheme } from '@/lib/theme/ThemeContext';

interface PersonCardProps {
  person: Person;
  status: 'complete' | 'partial' | 'missing';
  onClick?: () => void;
  selected?: boolean;
  childNumber?: number;
  compact?: boolean;
}

/* ── Formate une date ISO en DD/MM/YYYY ── */
function formatFullDate(iso: string | null): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  } catch {
    return iso;
  }
}

export default function PersonCard({ person, status, onClick, selected, childNumber, compact = false }: PersonCardProps) {
  const isSelf = person.is_self || person.relation_role === 'self';
  const isPartner = ['husband', 'wife', 'fiance', 'fiancee'].includes(person.relation_role || '');
  const isDeceased = !!person.death_date;
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const statusConfig = {
    complete: {
      border: 'border-panel-border-strong',
      ring: 'ring-panel-accent-soft',
      text: 'text-panel-accent',
      glow: '',
      dotColor: 'bg-panel-action',
      icon: CheckCircle2,
      label: 'Complet',
    },
    partial: {
      border: 'border-panel-border-strong',
      ring: 'ring-panel-accent-soft',
      text: 'text-panel-accent',
      glow: '',
      dotColor: 'bg-panel-action',
      icon: AlertTriangle,
      label: 'Partiel',
    },
    missing: {
      border: 'border-panel-border',
      ring: 'ring-panel-border',
      text: 'text-panel-retard',
      glow: '',
      dotColor: 'bg-[var(--panel-danger)]',
      icon: AlertCircle,
      label: 'Incomplet',
    },
  }[status];

  const StatusIcon = statusConfig.icon;

  // Gender-based theming
  const genderTheme =
    person.gender === 'male'
      ? {
        backdrop: 'from-blue-500/[0.10] to-transparent',
        ringHover: '',
        accentColor: 'rgba(59,130,246,0.15)',
      }
      : person.gender === 'female'
        ? {
          backdrop: 'from-pink-500/[0.10] to-transparent',
          ringHover: '',
          accentColor: 'rgba(236,72,153,0.15)',
        }
        : {
          backdrop: 'from-violet-500/[0.08] to-transparent',
          ringHover: '',
          accentColor: 'rgba(139,92,246,0.15)',
        };

  // Full date display: DD/MM/YYYY – DD/MM/YYYY
  const birthStr = formatFullDate(person.birth_date);
  const deathStr = formatFullDate(person.death_date);
  const dateDisplay = birthStr
    ? deathStr ? `${birthStr} – ${deathStr}` : birthStr
    : '';

  // Gender-aware role label
  const roleLabel = person.relation_role === 'child' && childNumber !== undefined
    ? `${childNumber}${childNumber === 1 ? 'er' : 'ème'} Enfant`
    : getRoleLabel(person.relation_role, person.gender);

  // ─── COMPACT MODE (for A4 print) ───
  if (compact) {
    return (
      <div
        onClick={onClick}
        className={cn(
          'group relative flex h-full w-full cursor-pointer flex-col justify-center overflow-hidden transition-colors duration-200',
          'border  px-2 py-1.5 rounded-lg',
          statusConfig.border,
          isDeceased && 'opacity-75',
          selected && cn('ring-1 scale-[1.02]', statusConfig.ring),
          isSelf && 'ring-1 ring-panel-accent-soft'
        )}
        style={{
          background: isDark ? 'rgba(10,15,24,0.95)' : 'rgba(255,255,255,0.95)',
        }}
      >

        {/* Crown badge for self */}
        {isSelf && (
          <div className="absolute -right-0.5 -top-0.5 z-20 flex h-4 w-4 items-center justify-center rounded-full border border-panel-border-strong bg-panel-badge">
            <Crown size={8} className="text-panel-accent" />
          </div>
        )}

        <div className="flex flex-col items-center justify-center text-center gap-0.5 w-full">
          {/* First name */}
          <p className="w-full truncate text-xs font-medium leading-tight text-panel-heading">
            {person.first_name || 'Sans prénom'}
          </p>
          {/* Last name */}
          <p className="w-full truncate text-xs font-medium leading-tight text-panel-heading">
            {person.last_name || 'Sans nom'}
          </p>
          {/* Role */}
          <span className="w-full truncate text-[7px] font-medium   leading-snug"
            style={{ color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(26,35,50,0.6)' }}
          >
            {roleLabel}
          </span>
          {/* Date only */}
          <p className="w-full truncate font-mono text-xs font-medium text-panel-heading leading-snug mt-0.5">
            {dateDisplay || '-'}
          </p>
        </div>
      </div>
    );
  }

  // ─── NORMAL MODE ───
  return (
    <div
      onClick={onClick}
      className={cn(
        'group relative flex h-full w-full cursor-pointer flex-col justify-center overflow-hidden rounded-2xl transition-colors duration-300',
        'border-2  px-4 py-3',
        statusConfig.border,
        isDeceased && 'opacity-75',
        selected
          ? cn('ring-2 scale-[1.04]', statusConfig.ring, statusConfig.glow)
          : cn('', genderTheme.ringHover),
        isSelf && 'ring-1 ring-panel-accent-soft'
      )}
      style={{
        background: isDark ? 'rgba(10,15,24,0.95)' : 'rgba(255,255,255,0.95)',
      }}
    >
      {/* Background gradient based on gender */}
      <div
        className={cn(
          'pointer-events-none absolute inset-0 -z-10 rounded-2xl  opacity-60 transition-opacity group-hover:opacity-100',
          genderTheme.backdrop
        )}
      />

      {/* Top accent bar (tricolore subtil) */}

      {/* Crown badge for self */}
      {isSelf && (
        <div className="absolute -right-0.5 -top-0.5 z-20 flex h-6 w-6 items-center justify-center rounded-full border border-panel-border-strong bg-panel-badge ">
          <Crown size={11} className="text-panel-accent" />
        </div>
      )}

      {/* ── Content: Names prominent, no avatar ── */}
      <div className="flex flex-col items-center justify-center text-center gap-1 w-full">
        {/* First name : large and bold */}
        <p className="w-full truncate text-[19px] font-medium leading-tight text-panel-heading">
          {person.first_name || 'Sans prénom'}
        </p>
        {/* Last name : slightly smaller, uppercase */}
        <p className="w-full truncate text-[15px] font-medium leading-tight text-panel-heading">
          {person.last_name || 'Sans nom'}
        </p>

        {/* Role label : gendered */}
        <span className="mt-1 w-full truncate text-xs font-medium   leading-snug"
          style={{ color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(26,35,50,0.6)' }}
        >
          {roleLabel}
        </span>

        {/* Birth place : bold, black/white, visible */}
        <div className="flex items-center justify-center gap-1.5 w-full mt-1.5 px-1">
          <MapPin size={14} className="shrink-0 text-panel-heading" />
          <p className="truncate text-[13px] font-medium text-panel-heading leading-snug">
            {person.birth_place || 'Lieu inconnu'}
          </p>
        </div>

        {/* Birth / death dates : bold, black/white, visible */}
        <div className="flex items-center justify-center gap-1.5 w-full mt-0.5 px-1">
          <Calendar size={14} className="shrink-0 text-panel-heading" />
          <p className="truncate font-mono text-[13px] font-medium text-panel-heading leading-snug">
            {dateDisplay || 'Dates inconnues'}
          </p>
        </div>

        {/* Bottom row: status */}
        <div className="mt-1.5 flex items-center justify-center gap-1.5 shrink-0">
          <StatusIcon size={12} className={statusConfig.text} />
          <span className={cn('relative flex h-2 w-2 rounded-full', statusConfig.dotColor)}>
            {status === 'complete' && (
              <span className={cn('absolute inline-flex h-full w-full  rounded-full opacity-50', statusConfig.dotColor)} />
            )}
          </span>
          <span className="text-xs font-medium text-panel-muted text-panel-muted ml-0.5">
            {statusConfig.label}
          </span>
        </div>
      </div>
    </div>
  );
}