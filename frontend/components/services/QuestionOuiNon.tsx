'use client';

import { T } from '@/lib/translation';

/**
 * Une question Oui / Non des mini-tests d'éligibilité (pages Nationalité et
 * Logement / Programme). Boutons de 44 px ; l'état choisi est porté par
 * aria-pressed (lu par les lecteurs d'écran) et stylé avec la variante aria-pressed.
 */
const BASE = 'inline-flex h-11 min-w-14 items-center justify-center rounded-lg bg-slate-100 px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-200 active:bg-slate-300 aria-pressed:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert';

export default function QuestionOuiNon({ label, valeur, choisir }: { label: string; valeur: boolean | null; choisir: (v: boolean) => void }) {
    return (
        <div role="group" aria-label={label} className="flex items-center justify-between gap-3 py-3">
            <span className="text-sm text-slate-700">{label}</span>
            <div className="flex shrink-0 gap-2">
                <button type="button" aria-pressed={valeur === true} onClick={() => choisir(true)} className={`${BASE} aria-pressed:bg-rg-vert`}><T>Oui</T></button>
                <button type="button" aria-pressed={valeur === false} onClick={() => choisir(false)} className={`${BASE} aria-pressed:bg-slate-700`}><T>Non</T></button>
            </div>
        </div>
    );
}
