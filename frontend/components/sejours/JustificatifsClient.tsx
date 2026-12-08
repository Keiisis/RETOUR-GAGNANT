'use client'

// Espace client : liens vers les justificatifs de séjour payés.
// Rien n'est affiché si le client n'a aucun séjour payé.

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useTranslation, T } from '@/lib/translation'
import { CalendarDots, ArrowSquareOut } from '@phosphor-icons/react'

interface SejourClient { code: string; titre: string; date_arrivee: string | null; date_depart: string | null; personnes: number; lien: string }

export default function JustificatifsClient() {
    const { t } = useTranslation()
    const [sejours, setSejours] = useState<SejourClient[]>([])

    useEffect(() => {
        let annule = false
        ;(async () => {
            const { data: { session } } = await supabase.auth.getSession()
            if (!session?.access_token) return
            const res = await fetch('/api/client/sejours', { headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store' })
            const j = await res.json().catch(() => ({}))
            if (!annule && res.ok) setSejours(j.sejours || [])
        })().catch(() => { })
        return () => { annule = true }
    }, [])

    if (!sejours.length) return null

    const date = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '')

    return (
        <section className="mb-6">
            <h2 className="mb-2 text-sm font-medium text-panel-text"><T>Justificatifs de séjour</T></h2>
            <div className="space-y-2.5">
                {sejours.map(s => (
                    <a key={s.code} href={s.lien} target="_blank" rel="noopener noreferrer"
                        className="flex items-center justify-between gap-3 rounded-xl border border-panel-border bg-panel-surface p-4 hover:bg-panel-hover">
                        <div className="flex min-w-0 items-center gap-3">
                            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-[var(--panel-accent)]/20 bg-[var(--panel-accent-soft)]">
                                <CalendarDots className="h-5 w-5 text-[var(--panel-accent)]" />
                            </div>
                            <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{s.titre || t('Séjour')} · {s.code}</p>
                                <p className="mt-0.5 text-xs text-panel-muted">
                                    {s.date_arrivee ? `${date(s.date_arrivee)} → ${date(s.date_depart)} · ` : ''}{t('{p} pers.', { p: s.personnes })}
                                </p>
                            </div>
                        </div>
                        <span className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-lg border border-panel-border bg-panel-badge px-3 py-2 text-xs font-medium">
                            <ArrowSquareOut size={13} /> <T>Voir</T>
                        </span>
                    </a>
                ))}
            </div>
        </section>
    )
}
