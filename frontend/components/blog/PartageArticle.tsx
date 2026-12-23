'use client'

import { useState } from 'react'
import { useTranslation } from '@/lib/translation'
import { Coche } from '@/components/ui/pictos'

const BOUTON = 'inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-200 bg-white px-4 text-[15px] font-medium text-rg-encre transition-colors hover:border-rg-encre focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'

/** Partage en fin d'article : liens texte, sans couleurs de marque. */
export default function PartageArticle({ url, titre }: { url: string; titre: string }) {
    const { t } = useTranslation()
    const [copie, setCopie] = useState(false)
    const u = encodeURIComponent(url)
    const ti = encodeURIComponent(titre)
    const liens = [
        { nom: 'WhatsApp', href: `https://wa.me/?text=${ti}%20${u}` },
        { nom: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
        { nom: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
        { nom: 'X', href: `https://twitter.com/intent/tweet?text=${ti}&url=${u}` },
    ]

    const copier = async () => {
        try {
            await navigator.clipboard.writeText(url)
            setCopie(true)
            setTimeout(() => setCopie(false), 2000)
        } catch { /* presse-papiers refusé par le navigateur */ }
    }

    return (
        <ul className="flex flex-wrap gap-2">
            {liens.map(l => (
                <li key={l.nom}>
                    <a href={l.href} target="_blank" rel="noopener noreferrer" aria-label={`${t('Partager sur')} ${l.nom}`} className={BOUTON}>{l.nom}</a>
                </li>
            ))}
            <li>
                <button type="button" onClick={copier} className={BOUTON}>
                    <span aria-live="polite" className="inline-flex items-center gap-2">
                        {copie ? <><Coche taille={16} className="text-rg-vert" /> {t('Lien copié')}</> : t('Copier le lien')}
                    </span>
                </button>
            </li>
        </ul>
    )
}
