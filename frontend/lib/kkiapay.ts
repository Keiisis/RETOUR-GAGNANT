// ══════════════════════════════════════════════════════════════
//  Ouverture du widget Kkiapay — point d'entrée UNIQUE.
//
//  Chaque page ouvrait le widget à sa façon et n'écoutait que « succès » et
//  « échec ». Quand le client refermait la fenêtre sans payer, RIEN ne se
//  passait : le bouton restait en « paiement en cours », la commande créée
//  juste avant restait `pending`, et le client repartait sans savoir si son
//  argent avait bougé. C'est le pire état possible — l'incertitude.
//
//  La page du widget poste chaque étape à la fenêtre qui l'ouvre ({ name, data },
//  lu dans son script le 22/12/2026). PAYMENT_INIT part quand le client VALIDE
//  son formulaire : à partir de là, un débit est possible même s'il referme la
//  fenêtre. On écoute ces messages, les rappels du SDK et, en filet, le retrait
//  de l'élément `<kkiapay-widget>` (Échap, clic hors du cadre).
//
//  Garantie : exactement UN des quatre retours est appelé, une seule fois.
// ══════════════════════════════════════════════════════════════

/* eslint-disable @typescript-eslint/no-explicit-any */

/* Les pages déclarent déjà `openKkiapayWidget` sur Window de façon stricte :
   on ne redéclare rien, on lit la fenêtre au travers d'un type local. */
type FenetreKkiapay = {
    openKkiapayWidget?: (config: any) => void
    addKkiapayListener?: (evenement: string, rappel: (donnees: any) => void) => void
    removeKkiapayListener?: (evenement: string) => void
}

export interface ConfigKkiapay {
    amount: number
    key: string
    sandbox?: boolean
    position?: string
    phone?: string
    email?: string
    name?: string
    data?: string
    [k: string]: unknown
}

export interface RetoursKkiapay {
    /** Transaction à faire trancher par le serveur (lib/verifier-paiement) : succès annoncé
     *  (`reussie`), ou fenêtre refermée alors qu'un paiement portait cette référence. */
    onTransaction: (transactionId: string, reussie: boolean) => void
    /** Paiement lancé, fenêtre refermée sans référence : un débit reste possible, ne rien annuler. */
    onIncertain: () => void
    /** Refus annoncé, sans transaction à vérifier : nouvel essai permis, ne rien annuler. */
    onEchec: (motif?: string) => void
    /** Fenêtre refermée sans paiement lancé : rien n'a été débité, seul cas où la commande peut être annulée. */
    onAnnule: () => void
}

/** Délai laissé à un événement officiel avant de conclure à un abandon. */
const GRACE_MS = 400

let observateur: MutationObserver | null = null
let minuteur: ReturnType<typeof setTimeout> | null = null
let ecouteur: ((e: MessageEvent) => void) | null = null

function nettoyer() {
    observateur?.disconnect()
    observateur = null
    if (minuteur) { clearTimeout(minuteur); minuteur = null }
    if (ecouteur) { window.removeEventListener('message', ecouteur); ecouteur = null }
}

/** Le widget est-il encore à l'écran ? */
function widgetPresent(): boolean {
    return typeof document !== 'undefined' && !!document.querySelector('kkiapay-widget')
}

const idTransaction = (d: any): string => String(d?.transactionId || d?.transaction_id || '')
const vientDeKkiapay = (origine: string) => /^https:\/\/([\w-]+\.)*kkiapay\.me$/.test(origine)

/**
 * Ouvre le widget et garantit un retour, quoi que fasse le client.
 *
 * Renvoie `false` si le SDK n'est pas encore chargé — l'appelant doit alors
 * afficher un message plutôt que de laisser un bouton sans effet.
 */
export function ouvrirKkiapay(config: ConfigKkiapay, retours: RetoursKkiapay): boolean {
    if (typeof window === 'undefined') return false
    const w = window as unknown as FenetreKkiapay
    if (typeof w.openKkiapayWidget !== 'function') return false

    nettoyer()
    let termine = false
    const conclure = (action: () => void) => {
        if (termine) return
        termine = true
        nettoyer()
        action()
    }

    let lance = false
    let refus: { motif?: string } | null = null
    let tx = ''

    // Une fermeture suit parfois un succès de quelques millisecondes : on le laisse arriver d'abord.
    const fermer = () => {
        if (termine) return
        if (minuteur) clearTimeout(minuteur)
        minuteur = setTimeout(() => conclure(() => {
            if (tx && (lance || refus)) retours.onTransaction(tx, false)
            else if (refus) retours.onEchec(refus.motif)
            else if (lance) retours.onIncertain()
            else retours.onAnnule()
        }), GRACE_MS)
    }

    const evenement = (nom: unknown, d?: any) => {
        if (termine) return
        switch (nom) {
            case 'PAYMENT_INIT': // renvoyé à chaque nouvel essai dans la même fenêtre
                lance = true; refus = null; tx = ''
                return
            case 'PENDING_PAYMENT':
            case 'WAVE_LINK':
                lance = true; tx = idTransaction(d) || tx
                return
            case 'PAYMENT_FAILED':
                /* Pas encore conclu : le widget laisse réessayer dans la même fenêtre, et annonce
                   aussi un échec quand il perd le réseau. L'issue se lit à la fermeture. */
                refus = { motif: typeof d?.reason === 'string' ? d.reason : undefined }
                tx = idTransaction(d) || tx
                return
            case 'PAYMENT_SUCCESS':
                conclure(() => retours.onTransaction(idTransaction(d) || tx, true))
                return
            case 'PAYMENT_ABORTED':
            case 'CLOSE_WIDGET':
                tx = idTransaction(d) || tx
                fermer()
        }
    }

    // `addKkiapayListener` ÉCRASE le rappel précédent pour un événement donné :
    // passer par ce module garantit qu'il n'y a qu'un seul propriétaire.
    w.addKkiapayListener?.('success', d => evenement('PAYMENT_SUCCESS', d))
    w.addKkiapayListener?.('failed', d => evenement('PAYMENT_FAILED', d))
    w.addKkiapayListener?.('aborted', d => evenement('PAYMENT_ABORTED', d))
    ecouteur = e => { if (vientDeKkiapay(e.origin)) evenement(e.data?.name, e.data?.data) }
    window.addEventListener('message', ecouteur)

    // ── Filet : disparition de l'élément du DOM ─────────────────
    if (typeof MutationObserver !== 'undefined') {
        let vuALEcran = false
        observateur = new MutationObserver(() => {
            if (widgetPresent()) { vuALEcran = true; return }
            if (vuALEcran) fermer()
        })
        observateur.observe(document.body, { childList: true, subtree: true })
    }

    try {
        w.openKkiapayWidget(config)
        return true
    } catch {
        nettoyer()
        return false
    }
}

/** À appeler si l'écran est démonté pendant qu'un paiement est ouvert. */
export function arreterSurveillanceKkiapay() {
    nettoyer()
}
