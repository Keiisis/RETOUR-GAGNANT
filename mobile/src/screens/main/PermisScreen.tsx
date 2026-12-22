/* Permis de conduire béninois (g-services\gs-permis.html).
   Couverture graphique (route vue de haut) + choix d'abord : 10 catégories en lignes
   radio, rien de choisi. Catégories, âges minimum et TARIFS lus à /api/permis-types
   (prix de la base, jamais dans le code). Tarif non fixé : « Tarif à confirmer »,
   écrit une seule fois sous la liste ; la personne peut alors prendre rendez-vous
   (sélecteur canon). Tarif fixé : feuille « Inscription » (auto-école facultative,
   /api/driving-schools) puis /api/services/permis-checkout, Kkiapay, /api/checkout/verify. */

import React, { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'
import { toast } from '../../lib/feedback'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import KkiapayModal from '../../components/KkiapayModal'
import { Bouton } from '../../components/g/Bouton'
import { Champ } from '../../components/g/Champ'
import { Feuille } from '../../components/g/Feuille'
import { FeuilleRdvService } from '../../components/g/FeuilleRdvService'
import { Etapes, FicheService, LigneCompte, Paragraphe, Questions } from '../../components/g/FicheService'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { espace } from '../../config/theme'
import { issueAffichee, textesPaiementSuivi, usePaiementSuivi } from '../../lib/paiement-suivi'
import { BlocPaiementSuivi } from '../../components/g/BlocPaiementSuivi'
import { CODE_COMPTE_SANS_EMAIL, TITRE_COMPTE_SANS_EMAIL, fetchWithTimeout, phraseRefus } from '../../lib/fetch'
import { authHeaders } from '../../config/api'
import { avecMemoire, etatMemorise } from '../../lib/memoire'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'
const CIBLE_PERMIS = 'service:permis'

interface PermisType { id: string; category: string; label: string; description: string | null; age_min: number | null; price_eur: number | null; duration: string | null }
interface School { id: string; nom: string; ville: string | null }
interface Donnees { types: PermisType[]; schools: School[] }

/* Textes de la page web (frontend/lib/content/permis.ts, DEFAULT_PERMIS). */
const ETAPES = [
    { titre: 'Vous choisissez votre catégorie', desc: "Moto, voiture, poids lourd ou transport en commun : le tarif s’affiche selon la catégorie officielle choisie." },
    { titre: 'Nous montons votre dossier', desc: 'Inscription, pièces justificatives et orientation vers une auto-école partenaire proche de vous.' },
    { titre: 'Formation et examen', desc: "Cours de code, heures de conduite avec des moniteurs qualifiés, puis présentation à l’examen officiel." },
    { titre: 'Vous obtenez votre permis', desc: "Nous suivons votre dossier jusqu’à la remise de votre permis béninois officiel." },
]
const FAQ = [
    { q: 'Quelle catégorie de permis me faut-il ?', r: "Cela dépend de votre véhicule : moto, voiture particulière, poids lourd ou transport en commun. Chaque catégorie officielle a son tarif ; choisissez la vôtre et le prix s’affiche automatiquement. En cas de doute, nous vous conseillons." },
    { q: 'Puis-je échanger mon permis étranger ?', r: "Selon votre pays d’origine, un échange peut être possible. Contactez-nous : nous étudions votre situation et vous orientons vers la meilleure démarche." },
    { q: "L’auto-école est-elle comprise ?", r: 'Oui. Nous vous mettons en relation avec une auto-école partenaire agréée et nous coordonnons votre formation avec elle.' },
]

const prix = (n: number | null) => (n && n > 0 ? `${new Intl.NumberFormat('fr-FR').format(n)} €` : null)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function PermisScreen({ navigation }: { navigation: any }) {
    const { profile } = useAuth()
    const { t } = useLang()

    const memorise = etatMemorise<Donnees>('permis-types-ecoles', { types: [], schools: [] })
    const [types, setTypes] = useState<PermisType[]>(memorise.types)
    const [schools, setSchools] = useState<School[]>(memorise.schools)
    const [lu, setLu] = useState(false)
    const [typeId, setTypeId] = useState<string | null>(null)
    const [schoolId, setSchoolId] = useState<string | null>(null)
    const [inscription, setInscription] = useState(false)
    const [rdv, setRdv] = useState(false)
    /* Paiement Permis en vérification : aucune nouvelle inscription payante tant que le serveur n'a pas tranché. */
    const { suivi, relire, rafraichir, conclure, enCours } = usePaiementSuivi(profile?.id, CIBLE_PERMIS)
    const [telephone, setTelephone] = useState('')
    const [envoi, setEnvoi] = useState(false)
    const [showPay, setShowPay] = useState(false)
    const [pendingOrder, setPendingOrder] = useState<string | null>(null)
    const [payAmount, setPayAmount] = useState('')

    /* Fraîcheur zéro : ces listes portent des TARIFS, le réseau est toujours interrogé. */
    useEffect(() => {
        let vivant = true
        void avecMemoire<Donnees>(
            'permis-types-ecoles',
            async () => {
                const [tRes, sRes] = await Promise.all([
                    fetchWithTimeout(`${API_BASE}/api/permis-types`, { timeoutMs: 12000 }),
                    fetchWithTimeout(`${API_BASE}/api/driving-schools`, { timeoutMs: 12000 }).catch(() => null),
                ])
                if (!tRes.ok) throw new Error(`HTTP ${tRes.status}`)
                const tJson = await tRes.json().catch(() => ({}))
                const sJson = sRes?.ok ? await sRes.json().catch(() => ({})) : {}
                return {
                    types: Array.isArray(tJson.types) ? tJson.types : [],
                    schools: Array.isArray(sJson.schools) ? sJson.schools : [],
                }
            },
            (v) => { if (vivant) { setTypes(v.types); setSchools(v.schools) } },
            { fraicheurMs: 0 },
        ).finally(() => { if (vivant) setLu(true) })
        return () => { vivant = false }
    }, [])

    const choisi = types.find(x => x.id === typeId) || null
    const prixPret = !!(choisi && typeof choisi.price_eur === 'number' && choisi.price_eur > 0)
    const nom = `${profile?.prenom || ''} ${profile?.nom || ''}`.trim()
    const sansTarif = types.some(x => !(x.price_eur && x.price_eur > 0))

    const ouvrirInscription = () => { setSchoolId(null); setTelephone(profile?.phone || ''); setInscription(true) }

    const continuer = useCallback(async () => {
        if (!typeId) return
        setEnvoi(true)
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/services/permis-checkout`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                timeoutMs: 20000,
                body: JSON.stringify({
                    permis_type_id: typeId,
                    school_id: schoolId || undefined,
                    customer_name: nom,
                    customer_email: (profile?.email || '').trim().toLowerCase(),
                    customer_phone: telephone.trim(),
                    payment_method: 'kkiapay',
                }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok || !data.success) {
                if (__DEV__) console.warn('[Permis] réservation refusée', res.status, data.error)
                const refus = phraseRefus(res.status, data.code)
                toast(t(data.code === CODE_COMPTE_SANS_EMAIL ? TITRE_COMPTE_SANS_EMAIL : 'Réservation impossible'), refus ? t(refus) : t('Réessayez dans un instant.'))
                return
            }
            /* Montant XOF du SERVEUR uniquement ; absent → pas de paiement. */
            const xof = Number(data.amount_xof)
            if (!Number.isFinite(xof) || xof <= 0) {
                toast(t('Montant indisponible'), t('Le montant à régler n’a pas pu être confirmé. Réessayez dans quelques minutes.'))
                return
            }
            setPendingOrder(String(data.order_id))
            setPayAmount(`${Math.round(xof)} FCFA`)
            setInscription(false)
            setShowPay(true)
        } catch {
            toast(t('Erreur réseau'), t('Vérifiez votre connexion et réessayez.'))
        } finally {
            setEnvoi(false)
        }
    }, [typeId, schoolId, nom, profile, telephone, t])

    /* Après le succès du widget : la commande n'est jamais annulée ; verify seul. Le dossier (catégorie, durée,
       auto-école relues dans la commande) est ouvert par le SERVEUR quand il solde la commande, verify ou
       webhook : l'app n'en crée plus (frontend/lib/commande-apres-paiement). */
    const surPaiement = useCallback(async (txId: string) => {
        setShowPay(false)
        const oid = pendingOrder
        if (!oid) return
        const issue = issueAffichee(await conclure({ order_id: oid, transaction_id: txId, service: 'Permis de Conduire' }), txId)
        setPendingOrder(null)
        navigation.navigate('ResultatPaiement', {
            etat: issue.etat,
            titre: issue.titre ? t(issue.titre) : undefined,
            objet: t('Permis de Conduire Béninois'),
            /* Délai mot pour mot du site (frontend/app/(routes)/services/permis-conduire/page.tsx l.20). */
            message: issue.phrases.length ? issue.phrases.map(x => t(x)).join(' ') : t('Notre équipe prend le relais sous 24 h. Reçu envoyé par e-mail.'),
            reference: txId || oid,
            actionLabel: t('Voir mes démarches'),
            actionRoute: 'Main',
            actionParams: { screen: 'Dossier' },
        })
    }, [pendingOrder, navigation, t, conclure])

    const action = suivi
        ? { libelle: t('Continuer'), onPress: () => {}, desactive: true, chargement: enCours, raison: t(textesPaiementSuivi(suivi).titre) }
        : !choisi
        ? { libelle: t('Continuer'), onPress: () => {}, desactive: true, raison: t('Choisissez une catégorie de permis.') }
        : prixPret
            ? { libelle: t('Continuer'), onPress: ouvrirInscription }
            : { libelle: t('Prendre rendez-vous'), onPress: () => setRdv(true) }

    const manque = telephone.trim().length < 6 ? t('Indiquez votre téléphone') : null

    return (
        <>
            <FicheService
                titre={t('Permis de conduire')}
                sousTitre={t('Conduisez au Bénin en toute légalité, avec une auto-école partenaire agréée.')}
                motif="route"
                navigation={navigation}
                partage="Permis de conduire béninois via Retour Gagnant : https://www.retourgagnantbenin.bj/services/permis-conduire"
                resume={choisi ? { libelle: t('Tarif'), valeur: prix(choisi.price_eur) ?? t('Tarif à confirmer') } : undefined}
                action={action}
            >
                {suivi ? <BlocPaiementSuivi suivi={suivi} onActualiser={relire} enCours={enCours} /> : null}
                <Section
                    titre={t('Choisir ma catégorie')}
                    pied={lu && !types.length ? t('Prix indisponible') : sansTarif ? t('Tarif à confirmer pour chaque catégorie.') : undefined}
                >
                    <Groupe role="radiogroup" libelle={t('Catégorie de permis')}>
                        {types.map(ty => (
                            <Ligne
                                key={ty.id}
                                type="radio"
                                titre={ty.label}
                                sous={ty.age_min ? `${t('Dès')} ${ty.age_min} ${t('ans')}` : undefined}
                                valeur={prix(ty.price_eur) ?? undefined}
                                coche={typeId === ty.id}
                                onPress={() => setTypeId(ty.id)}
                            />
                        ))}
                    </Groupe>
                </Section>
                <Paragraphe>{t("Vous êtes afro-descendant et vous vous installez ou séjournez au Bénin ? Obtenez un permis de conduire béninois officiel, en règle, et circulez l’esprit tranquille.")}</Paragraphe>
                <Etapes titre={t('Les étapes')} etapes={ETAPES.map(e => ({ titre: t(e.titre), desc: t(e.desc) }))} />
                <Questions titre={t('Questions fréquentes')} items={FAQ.map(f => ({ q: t(f.q), r: t(f.r) }))} />
            </FicheService>

            <Feuille
                visible={inscription}
                onFermer={() => setInscription(false)}
                titre={t('Inscription')}
                sousTitre={t('Étape 1 sur 2 : choisir, puis payer')}
                crans={['large']}
                fermable={!envoi}
                pied={<Bouton libelle={manque ?? t('Continuer vers le paiement')} desactive={!!manque} chargement={envoi} onPress={() => void continuer()} plein />}
            >
                {choisi ? (
                    <Section titre={t('Catégorie')}>
                        <Groupe><Ligne type="valeur" titre={choisi.label} valeur={prix(choisi.price_eur) ?? ''} /></Groupe>
                    </Section>
                ) : null}
                {schools.length ? (
                    <Section titre={t('Auto-école')} pied={t('Facultatif : sans choix, l’équipe vous oriente vers une auto-école proche de vous.')}>
                        <Groupe role="radiogroup" libelle={t('Auto-école')}>
                            {schools.map(s => (
                                <Ligne key={s.id} type="radio" titre={s.nom} sous={s.ville ?? undefined} coche={schoolId === s.id} onPress={() => setSchoolId(schoolId === s.id ? null : s.id)} />
                            ))}
                        </Groupe>
                    </Section>
                ) : null}
                <Section titre={t('Vos coordonnées')}>
                    <LigneCompte onModifier={() => { setInscription(false); navigation.navigate('EditProfil') }} />
                    {!profile?.phone ? (
                        <View style={{ marginTop: espace.e3 }}>
                            <Champ libelle={t('Téléphone ou WhatsApp (obligatoire)')} value={telephone} onChangeText={setTelephone} keyboardType="phone-pad" autoComplete="tel" />
                        </View>
                    ) : null}
                </Section>
            </Feuille>

            <FeuilleRdvService visible={rdv} onFermer={() => setRdv(false)} service="Permis de Conduire" contexte={choisi ? `${t('Permis de conduire')} : ${choisi.label}` : t('Permis de conduire')} />

            <KkiapayModal
                visible={showPay}
                amount={payAmount}
                serviceName={t('Permis de Conduire Béninois')}
                etape={t('Étape 2 sur 2 : payer')}
                onClose={() => setShowPay(false)}
                onTransaction={surPaiement}
                orderId={pendingOrder}
                cible={CIBLE_PERMIS}
                onCancel={(initie) => { if (initie) { setPendingOrder(null); rafraichir() } }}
            />
        </>
    )
}
