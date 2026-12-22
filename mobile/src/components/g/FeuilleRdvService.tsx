/* Prise de rendez-vous d'un service : le sélecteur canon (SelecteurRdv) branché sur
   l'API existante de l'app, sans toucher à sa sécurité.
   · Jours et heures libres : GET /api/availability (même source que le site).
   · Envoi : POST /api/rendez-vous, par le SERVEUR (contrôle du créneau, e-mails,
     notifications), avec authHeaders() qui porte le jeton et la preuve 2FA
     (lib/preuve-2fa.ts). Aucune écriture directe en base.
   · Un service nommé ouvre aussi son dossier (POST /api/mobile/dossiers, par la
     file de reprise), comme AppointmentsScreen.
   · « À propos de » = le service, en lecture seule ; jamais un motif présélectionné. */

import React, { useEffect, useState } from 'react'
import { authHeaders } from '../../config/api'
import { StyleSheet } from 'react-native'
import { couleurs, rayons } from '../../config/theme'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { toast } from '../../lib/feedback'
import { CODE_COMPTE_SANS_EMAIL, fetchWithTimeout, phraseRefus } from '../../lib/fetch'
import { envoyerOuMettreEnFile } from '../../lib/file-envois'
import { Bouton } from './Bouton'
import { Champ } from './Champ'
import { Feuille } from './Feuille'
import { Groupe, Ligne, Section } from './Liste'
import { ResultatContenu } from './Resultat'
import { SelecteurRdv, type DemandeRdv, type JourRdv, type ModeRdv } from './SelecteurRdv'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

interface JourApi { date: string; ferme?: boolean; slots?: { heure: string }[] }

/* Motifs du site (frontend/lib/constants/rdv-services.ts) : libellés, aucun prix. */
const MOTIFS = [
    { cle: 'passeport', libelle: 'Passeport & Documents Officiels' },
    { cle: 'logement', libelle: 'Acheter ou Louer un Bien' },
    { cle: 'business', libelle: 'Création d’Entreprise' },
    { cle: 'culture', libelle: 'Tourisme & Culture' },
    { cle: 'construction', libelle: 'Suivi de Chantier' },
    { cle: 'investissement', libelle: 'Investissement' },
    { cle: 'nationalite', libelle: 'Nationalité béninoise' },
    { cle: 'recherche-ancestrale', libelle: 'Recherche Ancestrale' },
    { cle: 'fa', libelle: 'Consultation Fa & Racines' },
    { cle: 'langues', libelle: 'Langues & Racines' },
    { cle: 'autres', libelle: 'Autres Services' },
    { cle: 'autre', libelle: 'Autre / Je ne sais pas encore' },
]

/** Jours et heures libres (GET /api/availability), lus quand la feuille s'ouvre. */
export function useJoursLibres(visible: boolean): JourRdv[] {
    const [jours, setJours] = useState<JourRdv[]>([])
    useEffect(() => {
        if (!visible) return
        let vivant = true
        fetchWithTimeout(`${API_BASE}/api/availability?days=21`, { timeoutMs: 10000 })
            .then(r => r.json())
            .then((json) => {
                if (!vivant) return
                const liste: JourApi[] = Array.isArray(json?.jours) ? json.jours : []
                setJours(liste
                    .filter(j => !j.ferme && (j.slots?.length ?? 0) > 0)
                    .map(j => ({ date: j.date, creneaux: (j.slots ?? []).map(s => s.heure) })))
            })
            .catch(() => { if (vivant) setJours([]) })
        return () => { vivant = false }
    }, [visible])
    return jours
}

export function FeuilleRdvService({ visible, onFermer, service, contexte, ouvrirDossier = true, modeFige, onEnvoye }: {
    visible: boolean
    onFermer: () => void
    /** Nom du service tel que le serveur le connaît (« Création d'Entreprise »). */
    service: string
    /** Ligne « À propos de » (par défaut : le service). */
    contexte?: string
    ouvrirDossier?: boolean
    /** Façon d'échanger déjà choisie sur la fiche (Langues) : jamais redemandée. */
    modeFige?: ModeRdv
    /** Appelé une fois le nouveau rendez-vous enregistré par le serveur (report : l'ancien n'est annulé qu'ici). */
    onEnvoye?: () => Promise<void> | void
}) {
    const { t } = useLang()
    const { profile } = useAuth()
    const jours = useJoursLibres(visible)
    const [envoi, setEnvoi] = useState(false)

    const envoyer = async (d: DemandeRdv) => {
        setEnvoi(true)
        try {
            const motif = MOTIFS.find(m => m.cle === d.motif)?.libelle ?? d.motif
            const res = await fetchWithTimeout(`${API_BASE}/api/rendez-vous`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                body: JSON.stringify({
                    date: d.date,
                    heure: d.heure,
                    timeSlot: d.heure,
                    contactMethod: d.mode,
                    telephone: d.telephone,
                    service,
                    message: `Motif : ${motif}.`,
                }),
                timeoutMs: 20000,
            })
            const rep = await res.json().catch(() => ({})) as { id?: string; error?: string; code?: string }
            if (!res.ok) {
                if (__DEV__) console.warn('[RDV] envoi', res.status, rep.error)
                /* 403 de phraseRefus = phrase de paiement : sans objet pour un rendez-vous. */
                const p = res.status === 409 ? 'Ce créneau n’est plus disponible. Choisissez-en un autre.'
                    : phraseRefus(res.status === 403 ? 0 : res.status, /profil \(email\)/.test(rep.error ?? '') ? CODE_COMPTE_SANS_EMAIL : rep.code)
                toast(t('Erreur'), t(p ?? 'Le rendez-vous n’a pas pu être enregistré. Réessayez.'))
                return
            }
            if (ouvrirDossier) {
                const demande = {
                    chemin: '/api/mobile/dossiers',
                    service,
                    reference: rep.id ? String(rep.id) : undefined,
                    corps: { service_type: service, notes: `Dossier ouvert suite à une prise de rendez-vous (${d.date} à ${d.heure}).\nMotif : ${motif}.` },
                }
                try {
                    const r2 = await fetchWithTimeout(`${API_BASE}${demande.chemin}`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                        body: JSON.stringify(demande.corps),
                        timeoutMs: 20000,
                    })
                    // 402 = service payant : rendez-vous gardé, pas de dossier. Autre échec : file de reprise.
                    if (!r2.ok && r2.status !== 402) await envoyerOuMettreEnFile(demande)
                } catch { await envoyerOuMettreEnFile(demande) }
            }
            await onEnvoye?.()
            onFermer()
            toast(t('Demande envoyée'), t('Un conseiller confirme votre rendez-vous sous 24 h.'), 'success')
        } catch (e) {
            if (__DEV__) console.warn('[RDV] envoi', e)
            toast(t('Erreur'), t('Le rendez-vous n’a pas pu être enregistré. Vérifiez votre connexion, puis réessayez.'))
        } finally {
            setEnvoi(false)
        }
    }

    return (
        <SelecteurRdv
            visible={visible}
            onFermer={onFermer}
            jours={jours}
            motifs={MOTIFS}
            contexte={contexte ?? service}
            telephoneInitial={profile?.phone ?? ''}
            onEnvoyer={envoyer}
            envoi={envoi}
            modeFige={modeFige}
        />
    )
}

/* Demande de devis (recherche ancestrale) : feuille au cran moyen, sans jour ni heure
   (g-services\gs-recherche-ancestrale.html). Même route que le rendez-vous
   (POST /api/rendez-vous : date facultative côté serveur, motif = service), jeton et
   preuve 2FA par authHeaders(). Le devis arrive ensuite dans Factures et devis. */
export function FeuilleDevis({ visible, onFermer, service, libelle, forfait }: {
    visible: boolean
    onFermer: () => void
    /** Nom du service tel que le serveur le connaît (« Recherche Ancestrale »). */
    service: string
    /** Libellé affiché. */
    libelle: string
    /** Forfait lu (route ou API) ; absent : aucune ligne Forfait. */
    forfait?: string | null
}) {
    const { t } = useLang()
    const { profile } = useAuth()
    const [message, setMessage] = useState('')
    const [envoi, setEnvoi] = useState(false)
    const [envoye, setEnvoye] = useState(false)

    useEffect(() => {
        if (visible) { setMessage(''); setEnvoye(false) }
    }, [visible])

    const envoyer = async () => {
        setEnvoi(true)
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/rendez-vous`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                body: JSON.stringify({
                    service,
                    telephone: profile?.phone ?? undefined,
                    message: `Demande de devis : ${service}.${message.trim() ? `\n${message.trim()}` : ''}`,
                }),
                timeoutMs: 20000,
            })
            const rep = await res.json().catch(() => ({})) as { error?: string; code?: string }
            if (!res.ok) {
                if (__DEV__) console.warn('[Devis] demande', res.status, rep.error)
                const p = phraseRefus(res.status === 403 ? 0 : res.status, rep.code)
                toast(t('Erreur'), t(p ?? 'La demande n’a pas pu être envoyée. Réessayez.'))
                return
            }
            setEnvoye(true)
        } catch (e) {
            if (__DEV__) console.warn('[Devis] demande', e)
            toast(t('Erreur'), t('La demande n’a pas pu être envoyée. Vérifiez votre connexion, puis réessayez.'))
        } finally {
            setEnvoi(false)
        }
    }

    return (
        <Feuille
            visible={visible}
            onFermer={onFermer}
            titre={t('Devis')}
            crans={['moyen']}
            fermable={!envoi}
            pied={envoye ? undefined : (
                <Bouton
                    libelle={t('Envoyer ma demande')}
                    chargement={envoi}
                    note={t('Votre devis arrive dans Factures et devis : vous le signez, puis vous le payez.')}
                    onPress={envoyer}
                    plein
                />
            )}
        >
            {envoye ? (
                <ResultatContenu
                    etat="succes"
                    titre={t('Demande envoyée')}
                    phrase={t('Votre devis arrive dans Factures et devis.')}
                    resume={[{ libelle: t('Service'), valeur: libelle }]}
                    onFermer={onFermer}
                />
            ) : (
                <>
                    {/* Même bloc que le résumé de la confirmation (ResultatContenu) : surface variante, rayon tuile, aligné
                        sur le bord du corps de la feuille (16 dp), avant comme après l'envoi. */}
                    <Section style={styles.aligne}>
                        <Groupe style={styles.resume}>
                            <Ligne type="valeur" titre={t('Service')} valeur={libelle} />
                            {forfait ? <Ligne type="valeur" titre={t('Forfait')} valeur={forfait} /> : null}
                        </Groupe>
                    </Section>
                    <Section titre={t('Votre message')} style={styles.aligne}>
                        <Champ
                            libelle={t('Facultatif')}
                            value={message}
                            onChangeText={setMessage}
                            multiline
                            maxLength={500}
                        />
                    </Section>
                </>
            )}
        </Feuille>
    )
}

const styles = StyleSheet.create({
    aligne: { marginHorizontal: 0 },
    resume: { backgroundColor: couleurs.surfaceVariante, borderRadius: rayons.tuile },
})
