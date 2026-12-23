'use client'

import { useTranslation } from '@/lib/translation'
import { Calendrier } from '@/components/ui/pictos'
import type { Evenement } from '@/components/evenements/evenement'

// Fichier .ics (RFC 5545) fabriqué dans le navigateur à partir des vraies
// données de l'événement : aucun appel serveur. Sans heure de fin en base,
// pas de DTEND (aucune durée inventée).

const horodatage = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const echapper = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

/** Lignes de 75 octets au plus, suite précédée d'une espace. */
function plier(ligne: string): string {
    const encodeur = new TextEncoder()
    let sortie = ''
    let octets = 0
    for (const c of ligne) {
        const n = encodeur.encode(c).length
        if (octets + n > 74) { sortie += '\r\n '; octets = 1 }
        sortie += c
        octets += n
    }
    return sortie
}

export function fichierIcs(evt: Evenement, origine: string): string | null {
    const debut = new Date(evt.start_date)
    if (isNaN(debut.getTime())) return null
    const fin = evt.end_date ? new Date(evt.end_date) : null
    const resume = (evt.short_description || evt.description || '').trim()
    const lignes = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Retour Gagnant Bénin//Événements//FR',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'BEGIN:VEVENT',
        `UID:${evt.id}@retourgagnantbenin.bj`,
        `DTSTAMP:${horodatage(new Date())}`,
        `DTSTART:${horodatage(debut)}`,
        ...(fin && !isNaN(fin.getTime()) ? [`DTEND:${horodatage(fin)}`] : []),
        `SUMMARY:${echapper(evt.title)}`,
        ...(evt.location ? [`LOCATION:${echapper(evt.location)}`] : []),
        ...(resume ? [`DESCRIPTION:${echapper(resume)}`] : []),
        `URL:${origine}/evenements/${evt.slug}`,
        'END:VEVENT',
        'END:VCALENDAR',
    ]
    return lignes.map(plier).join('\r\n') + '\r\n'
}

export default function AjouterAgenda({ evt, className = '' }: { evt: Evenement; className?: string }) {
    const { t } = useTranslation()

    const telecharger = () => {
        const contenu = fichierIcs(evt, window.location.origin)
        if (!contenu) return
        const url = URL.createObjectURL(new Blob([contenu], { type: 'text/calendar;charset=utf-8' }))
        const lien = document.createElement('a')
        lien.href = url
        lien.download = `${evt.slug || 'evenement'}.ics`
        document.body.appendChild(lien)
        lien.click()
        lien.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
    }

    return (
        <button type="button" onClick={telecharger} className={`inline-flex min-h-11 items-center gap-2 rounded text-[15px] font-semibold text-rg-vert-fonce hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert ${className}`}>
            <Calendrier taille={18} /> {t('Ajouter à mon agenda')}
        </button>
    )
}
