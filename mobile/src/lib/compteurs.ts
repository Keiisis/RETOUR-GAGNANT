/* Compteurs de l'accueil et de la barre d'onglets : dossier le plus récent,
   notifications non lues, messages non lus. Source UNIQUE, extraite de
   HomeScreen (mêmes requêtes Supabase, même mémoire de réponses) pour que la
   pastille de l'onglet Messages et l'écran Aujourd'hui annoncent le même nombre. */

import { useCallback, useState } from 'react'
import { supabase } from '../config/supabase'
import { useAuth } from '../contexts/AuthContext'
import { lire } from './stockage'
import { aEnMemoire, avecMemoire, cleDuClient, etatMemorise } from './memoire'
import { statutDossierMobile } from './statuts'

/** `id` : identifiant du dossier (dossier_tracking), absent d'une mémoire écrite avant le 21/12/2026. */
export interface DossierInfo { id?: string; status: string; progress: number; service_type: string | null }
export interface Compteurs { dossier: DossierInfo | null; notifs: number; messages: number }

const VIDE: Compteurs = { dossier: null, notifs: 0, messages: 0 }

export function useCompteurs() {
    const { profile } = useAuth()
    const cle = cleDuClient(profile?.id, 'accueil')
    const [valeur, setValeur] = useState<Compteurs>(() => etatMemorise<Compteurs>(cle, VIDE))
    /** Lecture impossible ET rien en mémoire : l'écran dit « chargement impossible », jamais « aucune démarche ». */
    const [erreur, setErreur] = useState(false)
    /** Faux tant que ni la mémoire ni le réseau n'ont répondu : l'écran montre un squelette, pas un état vide. */
    const [pret, setPret] = useState(() => aEnMemoire(cle))

    const rafraichir = useCallback(async () => {
        if (!profile) return
        const r = await avecMemoire<Compteurs>(
            cle,
            async () => {
                /* Rattachement par identifiant OU par e-mail de la session : la plupart des
                   dossiers et des fils créés hors application ne portent QUE l'e-mail.
                   `ilike` : la règle RLS compare en minuscules. */
                const email = String(profile.email || '').trim().toLowerCase()
                const parDossier = [`client_id.eq.${profile.id}`]
                const parFil = [`client_id.eq.${profile.id}`]
                if (email) {
                    parDossier.push(`client_email.ilike.${email}`)
                    parFil.push(`email.ilike.${email}`)
                }
                const [dossierRes, notifRes, filsRes] = await Promise.all([
                    supabase.from('dossier_tracking').select('id, statut, progression, service_type')
                        .or(parDossier.join(',')).order('created_at', { ascending: false }).limit(1),
                    supabase.from('notifications').select('id', { count: 'exact', head: true })
                        .eq('user_id', profile.id).eq('is_read', false),
                    supabase.from('messages').select('id')
                        .or(parFil.join(','))
                        .order('created_at', { ascending: false }).limit(50),
                ])
                /* Une erreur lève : la mémoire garde la dernière valeur connue. */
                const erreur = dossierRes.error || notifRes.error || filsRes.error
                if (erreur) throw new Error(erreur.message)

                const tr = (dossierRes.data?.[0] ?? null) as { id: string; statut: string; progression: number | null; service_type: string | null } | null
                const dossier: DossierInfo | null = tr
                    ? {
                        id: tr.id,
                        status: statutDossierMobile(tr.statut),
                        progress: typeof tr.progression === 'number' ? tr.progression : 0,
                        service_type: tr.service_type,
                    }
                    : null

                let messages = 0
                const fils = (filsRes.data || []).map(f => String(f.id))
                if (fils.length > 0) {
                    const dernierPassage = lire(`@rg_chat_last_seen_${profile.id}`) ?? null
                    /* Tout ce qui n'est pas écrit par le client : agent ET messages système. */
                    let q = supabase.from('chat_messages')
                        .select('id', { count: 'exact', head: true })
                        .in('conversation_id', fils).neq('role', 'client')
                    if (dernierPassage) q = q.gt('created_at', dernierPassage)
                    const { count, error } = await q
                    if (error) throw new Error(error.message)
                    messages = count || 0
                }
                return { dossier, notifs: notifRes.count || 0, messages }
            },
            (v) => setValeur(v),
            { fraicheurMs: 10_000 },
        )
        setErreur(!r.ok)
        setPret(true)
    }, [profile, cle])

    return { ...valeur, erreur, pret, rafraichir }
}
