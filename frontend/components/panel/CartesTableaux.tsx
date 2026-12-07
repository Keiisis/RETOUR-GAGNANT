'use client'

// ══════════════════════════════════════════════════════════════
//  Tableaux des panneaux sur téléphone (04/12) : chaque ligne devient
//  une carte, chaque cellule une ligne « libellé : valeur ».
//
//  Une seule règle pour les trois panneaux, au lieu de réécrire chaque
//  tableau page par page : ce composant recopie le titre de colonne (th)
//  dans data-label sur chaque cellule, et globals.css (sous 768 px)
//  affiche ce libellé avant la valeur. Ordinateur : rien ne change.
//
//  Gardés en tableau : sans en-tête, marqués data-sans-cartes, ou plus
//  de 8 colonnes AVEC des champs à remplir (grilles de saisie). Un tableau
//  de lecture large (comptabilité : 10 colonnes) passe en cartes (07/12).
// ══════════════════════════════════════════════════════════════

import { useEffect } from 'react'

const MAX_COLONNES = 8

function etiqueter(racine: HTMLElement) {
    for (const table of racine.querySelectorAll('table')) {
        const entetes = [...table.querySelectorAll(':scope > thead > tr:last-child > th')]
        const libelles = entetes.flatMap(th => Array(Number(th.getAttribute('colspan')) || 1).fill((th.textContent || '').trim()))
        const grilleDeSaisie = libelles.length > MAX_COLONNES && !!table.querySelector(':scope > tbody :is(input, select, textarea)')
        if (table.hasAttribute('data-sans-cartes') || !libelles.length || grilleDeSaisie) {
            table.removeAttribute('data-cartes')
            continue
        }
        for (const tr of table.querySelectorAll(':scope > tbody > tr')) {
            let i = 0
            for (const cellule of tr.children) {
                // Cellule qui couvre toute la ligne (« Aucune donnée… ») : pas de libellé.
                const pleineLigne = libelles.length > 1 && (Number(cellule.getAttribute('colspan')) || 1) >= libelles.length
                const l = pleineLigne ? '' : libelles[i] ?? ''
                if (cellule.getAttribute('data-label') !== l) cellule.setAttribute('data-label', l)
                i += Number(cellule.getAttribute('colspan')) || 1
            }
        }
        if (!table.hasAttribute('data-cartes')) table.setAttribute('data-cartes', '')
    }
    // Zones qui défilent sans rien de focalisable dedans (grands tableaux, listes) :
    // atteignables au clavier, sinon leur contenu caché est inaccessible (axe
    // « scrollable-region-focusable »).
    for (const z of [racine, ...racine.querySelectorAll<HTMLElement>('[class*="overflow-x-auto"], [class*="overflow-auto"], [class*="overflow-y-auto"], [class*="overflow-x-scroll"]')]) {
        if (z.hasAttribute('tabindex')) continue
        const defile = z.scrollWidth > z.clientWidth + 1 || z.scrollHeight > z.clientHeight + 1
        if (defile && !z.querySelector('a[href], button, input, select, textarea, [tabindex]')) {
            z.tabIndex = 0
            if (!z.getAttribute('role')) z.setAttribute('role', 'region')
            if (!z.getAttribute('aria-label')) z.setAttribute('aria-label', 'Zone défilante')
        }
    }
}

export function CartesTableaux({ racine }: { racine: string }) {
    useEffect(() => {
        const el = document.getElementById(racine)
        if (!el) return
        let image = 0
        const passer = () => { cancelAnimationFrame(image); image = requestAnimationFrame(() => etiqueter(el)) }
        passer()
        // Les pages chargent leurs lignes après coup : on ré-étiquette à chaque ajout.
        const obs = new MutationObserver(passer)
        obs.observe(el, { childList: true, subtree: true })
        return () => { obs.disconnect(); cancelAnimationFrame(image) }
    }, [racine])
    return null
}
