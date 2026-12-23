/* Factures et devis (carte-g n° 43, g-argent.html) : « seule maison de l'argent ».
   Écran poussé dans la pile du Compte : titre en ligne, deux segments
   « À traiter » / « Réglées » (filtre d'affichage, un segment reste actif).
   Un devis « À signer » ouvre directement la feuille unique Signer → Payer → Résultat
   (FeuilleSignature : une seule feuille, étapes en glissement latéral). Les autres
   documents ouvrent leur fiche. Les montants viennent de l'API ; `null` ou illisible =
   « Prix indisponible » (ou « Montant sur le reçu » pour un document réglé).
   Données : mémoire rapide + base locale, puis /api/mobile/invoices (inchangé). */

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useFocusEffect, type RouteProp } from '@react-navigation/native'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { usePaymentSettings } from '../../contexts/PaymentSettingsContext'
import { couleurs, espace, texte } from '../../config/theme'
import { telechargerDocument } from '../../lib/documents'
import { toast } from '../../lib/feedback'
import { lireFactures, enregistrerFactures } from '../../lib/db/depots'
import { aEnMemoire, avecMemoire, etatMemorise } from '../../lib/memoire'
import { cleDocuments, estADevisSigner, estATraiter, lireDocumentsServeur, type Invoice } from '../../lib/documents-liste'
import { formaterFcfa } from '../../lib/montant'
import { lireReglement, type Reglement } from '../../lib/reglement'
import { lirePaiementSuivi } from '../../lib/paiement-suivi'
import { referenceAffichee } from '../../lib/reference'
import { convertirEnXof } from '../../lib/tarif'
import { langueActuelle, localeActuelle, dateLongue } from '../../lib/dates'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { Bouton } from '../../components/g/Bouton'
import { Entete } from '../../components/g/Entete'
import { EtatErreur, EtatVide, SqueletteListe } from '../../components/g/Etats'
import { Feuille } from '../../components/g/Feuille'
import { FeuilleSignature } from '../../components/g/FeuilleSignature'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Segmente } from '../../components/g/Segmente'
import { Statut, type EtatStatut } from '../../components/g/Badge'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'
type Nav = NativeStackNavigationProp<RootStackParamList, 'Invoices'>

/* Libellés alignés sur le site (DOC_FIN_LIBELLE_CLIENT) ; la forme (coche, point, « ! »,
   anneau) est donnée par `etat` : l'état n'est jamais porté par la couleur seule. */
const STATUT_DEVIS: Record<string, { label: string; etat: EtatStatut }> = {
    brouillon: { label: 'Brouillon', etat: 'avenir' },
    envoye: { label: 'À signer', etat: 'attente' },
    accepte: { label: 'Signé', etat: 'fait' },
    signe: { label: 'Signé', etat: 'fait' },
    refuse: { label: 'Refusé', etat: 'erreur' },
    expire: { label: 'Expiré', etat: 'avenir' },
    paye: { label: 'Payé', etat: 'fait' },
    en_retard: { label: 'En retard', etat: 'erreur' },
    annule: { label: 'Annulé', etat: 'avenir' },
}
const STATUT_FACTURE: Record<string, { label: string; etat: EtatStatut }> = {
    paid: { label: 'Réglée', etat: 'fait' },
    pending: { label: 'À payer', etat: 'attente' },
    cancelled: { label: 'Annulée', etat: 'avenir' },
    en_retard: { label: 'En retard', etat: 'erreur' },
    refunded: { label: 'Remboursée', etat: 'avenir' },
}

function statutDe(d: Invoice): { label: string; etat: EtatStatut } {
    if (d.type === 'devis') {
        const brut = String(d.raw_status || '').toLowerCase()
        return STATUT_DEVIS[brut] || (d.signed_at ? STATUT_DEVIS.signe : STATUT_DEVIS.envoye)
    }
    if (d.status === 'pending' && String(d.raw_status || '').toLowerCase() === 'en_retard') return STATUT_FACTURE.en_retard
    return STATUT_FACTURE[d.status] || STATUT_FACTURE.pending
}

type Segment = 'traiter' | 'reglees'

/** Document ouvert dans la feuille Signer → Payer ; `reste` présent = directement l'étape Payer. */
interface Flux { doc: Invoice; reste?: number }

export default function InvoicesScreen({ navigation, route }: { navigation: Nav; route: RouteProp<RootStackParamList, 'Invoices'> }) {
    const { profile } = useAuth()
    const { t } = useLang()
    const { kkiapayEnabled, kkiapayPublicKey } = usePaymentSettings()
    /* Paiement dans l'application : Kkiapay ouvert par l'admin ET clé présente (règle du site). */
    const paiementEnApplication = kkiapayEnabled && !!kkiapayPublicKey

    const cleDocs = cleDocuments(profile?.id)
    const [docs, setDocs] = useState<Invoice[]>(() => etatMemorise<Invoice[]>(cleDocs, []))
    const [chargement, setChargement] = useState(() => !aEnMemoire(cleDocs))
    const [erreur, setErreur] = useState(false)
    const [rafraichit, setRafraichit] = useState(false)
    const [segment, setSegment] = useState<Segment>(() => route.params?.segment ?? 'traiter')
    /* Notification de règlement alors que l'écran est déjà ouvert : on bascule sur « Réglées ». */
    const segmentDemande = route.params?.segment
    useEffect(() => { if (segmentDemande) setSegment(segmentDemande) }, [segmentDemande])

    /* « force » : après une signature ou un paiement, le serveur est relu même si la mémoire est fraîche
       (sinon « À traiter » restait affiché sous le résultat « Paiement reçu »). */
    const charger = useCallback(async (force = false) => {
        /* Le profil arrive APRÈS la fin du chargement de la session : tant qu'il manque,
           le squelette reste, jamais l'état vide. */
        if (!profile) return
        /* Repli : la réserve SQLite, si la mémoire rapide était vide. */
        if (!aEnMemoire(cleDocs)) {
            try {
                const locales = await lireFactures<Invoice>(profile.id)
                if (locales.length > 0) { setDocs(locales); setChargement(false) }
            } catch { /* confort seulement */ }
        }
        const r = await avecMemoire<Invoice[]>(
            cleDocs,
            lireDocumentsServeur,
            (liste, depuisCache) => {
                setDocs(liste)
                setChargement(false)
                if (!depuisCache) void enregistrerFactures(profile.id, liste as unknown as Array<Record<string, unknown>>)
            },
            force ? { fraicheurMs: 0 } : undefined,
        )
        setErreur(!r.ok)
        setChargement(false)
        setRafraichit(false)
    }, [profile, cleDocs])

    /* Relu à chaque retour sur l'écran : après une signature ou un paiement, le statut est celui du serveur. */
    useFocusEffect(useCallback(() => { void charger() }, [charger]))

    const aTraiter = useMemo(() => docs.filter(estATraiter), [docs])
    const reglees = useMemo(() => docs.filter(d => !estATraiter(d) && statutDe(d).etat === 'fait'), [docs])
    const clos = useMemo(() => docs.filter(d => !estATraiter(d) && statutDe(d).etat !== 'fait'), [docs])

    /** null = pas de montant lisible dans l'API. */
    const montantDe = (d: Invoice): string | null => {
        if (typeof d.amount !== 'number' || !Number.isFinite(d.amount)) return null
        if (d.currency === 'XOF' || d.currency === 'XAF') return formaterFcfa(d.amount)
        if (d.currency === 'EUR') return `${d.amount.toLocaleString(localeActuelle())} €`
        return `${d.amount} ${d.currency}`
    }
    const dateDe = (iso: string) => dateLongue(new Date(iso), { day: 'numeric', month: 'short', year: 'numeric' })
    const objetDe = (d: Invoice) => `${d.type === 'devis' ? t('Devis') : t('Facture')} ${d.description || ''}`.trim()
    /** Montant absent : un document réglé renvoie au reçu ; sinon « Prix indisponible ». */
    const manque = (d: Invoice) => (statutDe(d).etat === 'fait' ? t('Montant sur le reçu') : t('Prix indisponible'))

    /* ── Fiche d'un document (feuille) : détail, puis l'action que le SERVEUR autorise ── */
    const [ouverteId, setOuverteId] = useState<string | null>(null)
    const ouverte = useMemo(() => docs.find(d => d.id === ouverteId) || null, [docs, ouverteId])
    /* Paiement déjà lancé sur ce document : ni « Payer », ni lien vers le site ; la feuille de paiement montre où il en est. */
    const paiementLance = !!ouverte && !!lirePaiementSuivi(profile?.id, `devis:${ouverte.id}`)
    const [reglement, setReglement] = useState<Reglement | null>(null)
    const [reglementErreur, setReglementErreur] = useState(false)
    const [telechargement, setTelechargement] = useState(false)

    const statutOuverte = ouverte?.raw_status
    useEffect(() => {
        setReglement(null)
        setReglementErreur(false)
        if (!ouverteId) return
        let vivant = true
        void lireReglement(ouverteId).then(r => {
            if (!vivant) return
            if (r) setReglement(r)
            else setReglementErreur(true)
        })
        return () => { vivant = false }
    }, [ouverteId, statutOuverte])

    /* Fiche → feuille de paiement : deux feuilles distinctes, la seconde s'ouvre quand la première a fini de se fermer. */
    const apres = (suite: () => void) => { setTimeout(suite, 350) }

    /* ── Signer → Payer → Résultat : UNE feuille ── */
    const [flux, setFlux] = useState<Flux | null>(null)

    const surSignee = useCallback((suite: 'payer' | 'fin') => {
        void charger(true)
        if (suite === 'payer') return
        setFlux(null)
        toast(t('Devis signé'), t('Votre signature est enregistrée.'))
    }, [charger, t])

    /* Retour d'un lien « ouvrir » (devis signé ailleurs, message du fil, Aujourd'hui) : on reprend à la bonne étape. */
    const aRouvrir = route.params?.ouvrir
    useEffect(() => {
        if (!aRouvrir) return
        const d = docs.find(x => x.id === aRouvrir)
        if (!d) return
        const minuterie = setTimeout(async () => {
            navigation.setParams({ ouvrir: undefined })
            const r = await lireReglement(d.id)
            if (r?.peut_signer) setFlux({ doc: d })
            else if (r?.peut_payer && paiementEnApplication) setFlux({ doc: d, reste: r.reste_xof })
            else setOuverteId(d.id)
        }, 400)
        return () => clearTimeout(minuterie)
    }, [aRouvrir, docs, navigation, paiementEnApplication])

    /* Moyens absents de l'application : page publique du site (lien à capacité). */
    const ouvrirLienPublic = (lien: string) =>
        Linking.openURL(`${API_BASE}${lien}`).catch(() =>
            toast(t('Ouverture impossible'), t('Réessayez dans un instant.')))

    /* Téléchargement : un VRAI PDF, produit par le générateur officiel de l'agence. */
    const telecharger = async (inv: Invoice) => {
        const estDevis = inv.type === 'devis'
        setTelechargement(true)
        try {
            const r = await telechargerDocument(
                `${API_BASE}/api/mobile/invoices/${inv.id}/pdf?lang=${langueActuelle()}`,
                `${estDevis ? 'Devis' : 'Facture'}-${inv.invoice_ref || inv.id}`,
            )
            if (!r.ok) toast(t('Téléchargement impossible'), t(r.erreur || 'Réessayez dans un instant.'))
            else if (!r.partage) toast(estDevis ? t('Devis enregistré') : t('Facture enregistrée'), t('Le document est sur votre téléphone.'))
        } finally { setTelechargement(false) }
    }

    /* Un devis « À signer » s'ouvre directement sur la signature, sans fiche intermédiaire. */
    const ouvrir = (d: Invoice) => { if (estADevisSigner(d)) setFlux({ doc: d }); else setOuverteId(d.id) }

    const ligneDe = (d: Invoice) => {
        const s = statutDe(d)
        const montant = montantDe(d)
        return (
            <Ligne
                key={d.id}
                titre={d.description || (d.type === 'devis' ? t('Devis') : t('Facture'))}
                /* Réglé : la date du règlement (historique des paiements, ex-écran Payments) ; sinon la date d'émission. */
                sous={d.paid_at && s.etat === 'fait'
                    ? `${referenceAffichee(d.invoice_ref)}, ${t('réglé le')} ${dateDe(d.paid_at)}`
                    : `${referenceAffichee(d.invoice_ref)}, ${dateDe(d.issued_at)}`}
                droite={(
                    <View style={styles.droite}>
                        {montant
                            ? <Text style={[texte.corpsFort, styles.encre]}>{montant}</Text>
                            : <Text style={[texte.note, styles.gris]}>{manque(d)}</Text>}
                        <Statut etat={s.etat} libelle={t(s.label)} />
                    </View>
                )}
                accessibilityLabel={`${d.type === 'devis' ? t('Devis') : t('Facture')} ${d.invoice_ref}, ${d.description ?? ''}, ${montant ?? manque(d)}, ${t(s.label)}`}
                onPress={() => ouvrir(d)}
            />
        )
    }

    const liste = segment === 'traiter' ? aTraiter : reglees
    const vide = !chargement && !docs.length && !!profile

    /* Feuille Signer : le total est le montant du devis converti en XOF (parité fixe pour l'euro) ; null = prix indisponible. */
    const totalXof = flux ? (typeof flux.doc.amount === 'number' && Number.isFinite(flux.doc.amount) ? convertirEnXof(flux.doc.amount, flux.doc.currency) : null) : undefined

    return (
        <View style={styles.ecran}>
            <ScrollView
                contentContainerStyle={{ paddingBottom: espace.e8 }}
                refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); void charger(true) }} tintColor={couleurs.action} colors={[couleurs.action]} />}
            >
                <Entete mode="poussee" titre={t('Factures et devis')} onRetour={() => navigation.goBack()} />
                <View style={styles.segments}>
                    <Segmente
                        libelle={t('Filtrer les documents')}
                        valeur={segment}
                        onChange={setSegment}
                        segments={[
                            { cle: 'traiter', libelle: `${t('À traiter')}${aTraiter.length ? ` (${aTraiter.length})` : ''}` },
                            { cle: 'reglees', libelle: t('Réglées') },
                        ]}
                    />
                </View>

                {(chargement || !profile) && !docs.length ? (
                    <View style={styles.marges}><SqueletteListe n={3} /></View>
                ) : erreur && !docs.length ? (
                    <EtatErreur onReessayer={() => { setChargement(true); void charger() }} />
                ) : vide ? (
                    <EtatVide
                        picto="recu"
                        titre={t('Aucun document pour le moment')}
                        phrase={t('Vos devis et vos factures apparaissent ici dès que l’agence les envoie.')}
                    />
                ) : (
                    <>
                        {liste.length ? (
                            <Section>
                                <Groupe>{liste.map(ligneDe)}</Groupe>
                            </Section>
                        ) : (
                            <EtatVide
                                picto={segment === 'traiter' ? 'coche' : 'recu'}
                                titre={segment === 'traiter' ? t('Rien à traiter') : t('Aucun règlement pour le moment')}
                                phrase={segment === 'traiter'
                                    ? t('Les devis à signer et les factures à régler apparaissent ici.')
                                    : t('Vos reçus apparaissent ici après chaque règlement.')}
                            />
                        )}
                        {segment === 'reglees' && clos.length ? (
                            <Section titre={t('Annulés ou expirés')}>
                                <Groupe>{clos.map(ligneDe)}</Groupe>
                            </Section>
                        ) : null}
                        {erreur ? <Text style={[texte.note, styles.horsLigne]}>{t('Actualisation impossible pour le moment. Tirez pour réessayer.')}</Text> : null}
                    </>
                )}
                {/* Réglage de la signature enregistrée (carte-g n° 47) : réutilisée à l'étape Signer. */}
                <Section>
                    <Groupe>
                        <Ligne titre={t('Ma signature')} sous={t('Enregistrée pour vos prochains devis')} picto="stylo" onPress={() => navigation.navigate('Signature')} />
                    </Groupe>
                </Section>
            </ScrollView>

            {/* ── Fiche du document : détail, puis payer / PDF (la signature s'ouvre sans fiche) ── */}
            <Feuille
                visible={!!ouverte}
                onFermer={() => setOuverteId(null)}
                titre={ouverte ? `${ouverte.type === 'devis' ? t('Devis') : t('Facture')} ${referenceAffichee(ouverte.invoice_ref)}` : undefined}
                crans={['moyen', 'large']}
                pied={ouverte ? (
                    <>
                        {reglement?.peut_signer ? (
                            <Bouton
                                libelle={t('Signer le devis')}
                                plein
                                onPress={() => { const d = ouverte; setOuverteId(null); apres(() => setFlux({ doc: d })) }}
                            />
                        ) : null}
                        {reglement?.peut_payer && (paiementEnApplication || paiementLance) ? (
                            <Bouton
                                libelle={paiementLance ? t('Suivre mon paiement') : `${t('Payer')} ${formaterFcfa(reglement.reste_xof) ?? ''}`.trim()}
                                plein
                                onPress={() => { const d = ouverte; const r = reglement.reste_xof; setOuverteId(null); apres(() => setFlux({ doc: d, reste: r })) }}
                            />
                        ) : null}
                        {reglement?.peut_payer && !!reglement.lien_public && !paiementLance ? (
                            <Bouton
                                libelle={paiementEnApplication ? t('Autres moyens de paiement') : t('Payer sur le site')}
                                variante={paiementEnApplication ? 'neutre' : 'action'}
                                plein
                                style={styles.second}
                                onPress={() => ouvrirLienPublic(reglement.lien_public as string)}
                            />
                        ) : null}
                        <Bouton
                            libelle={t('Télécharger le PDF')}
                            variante={reglement?.peut_signer || reglement?.peut_payer ? 'texte' : 'tonal'}
                            plein
                            chargement={telechargement}
                            style={styles.second}
                            onPress={() => void telecharger(ouverte)}
                        />
                        {reglement?.peut_payer && !paiementEnApplication && !reglement.lien_public && !paiementLance ? (
                            <Text style={[texte.note, styles.notePied]}>
                                {t('Aucun moyen de paiement configuré')}. {t('Contactez votre agent pour procéder au paiement.')}
                            </Text>
                        ) : null}
                        {reglementErreur ? (
                            <Text style={[texte.note, styles.notePied]}>
                                {t('Signature et paiement indisponibles pour le moment. Réessayez dans un instant.')}
                            </Text>
                        ) : null}
                    </>
                ) : null}
            >
                {ouverte ? (
                    <View style={styles.fiche}>
                        <Text style={[texte.montant, styles.encre]}>{montantDe(ouverte) ?? manque(ouverte)}</Text>
                        <View style={styles.statutLigne}>
                            <Statut etat={statutDe(ouverte).etat} libelle={t(statutDe(ouverte).label)} />
                        </View>
                        <Groupe style={styles.detail}>
                            <Ligne type="valeur" titre={ouverte.type === 'devis' ? t('Établi le') : t('Émise le')} valeur={dateDe(ouverte.issued_at)} />
                            {ouverte.type === 'devis'
                                ? <Ligne type="valeur" titre={t('Signé le')} valeur={ouverte.signed_at ? dateDe(ouverte.signed_at) : t('Pas encore signé')} />
                                : <Ligne type="valeur" titre={t('Réglée le')} valeur={ouverte.paid_at ? dateDe(ouverte.paid_at) : t('Pas encore réglée')} />}
                            {ouverte.type === 'devis' && ouverte.validite ? <Ligne type="valeur" titre={t('Validité')} valeur={ouverte.validite} /> : null}
                            <Ligne type="valeur" titre={t('Client')} valeur={ouverte.customer_name || '-'} />
                            <Ligne type="valeur" titre={t('Objet')} valeur={ouverte.description || '-'} />
                            {reglement?.peut_payer && reglement.deja_paye_xof > 0
                                ? <Ligne type="valeur" titre={t('Reste à payer')} valeur={formaterFcfa(reglement.reste_xof) ?? t('Prix indisponible')} />
                                : null}
                        </Groupe>
                    </View>
                ) : null}
            </Feuille>

            {/* Signer → Payer → Résultat : une seule feuille, étapes en glissement latéral. */}
            <FeuilleSignature
                visible={!!flux}
                onFermer={() => setFlux(null)}
                onSignee={surSignee}
                onPaye={() => void charger(true)}
                objet={flux ? objetDe(flux.doc) : ''}
                reference={flux ? referenceAffichee(flux.doc.invoice_ref) : undefined}
                total={totalXof}
                documentId={flux?.doc.id}
                paiement={flux ? { type: flux.doc.type === 'devis' ? 'devis' : 'facture' } : undefined}
                reste={flux?.reste}
            />
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge, marginTop: espace.e4 },
    segments: { marginHorizontal: espace.marge, marginBottom: espace.e1 },
    droite: { alignItems: 'flex-end', gap: espace.e1, flexShrink: 0 },
    horsLigne: { color: couleurs.texte2, marginHorizontal: espace.marge + 4, marginTop: espace.e3 },
    fiche: { paddingTop: espace.e2, gap: espace.e2 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    statutLigne: { flexDirection: 'row' },
    detail: { marginTop: espace.e3, borderWidth: 1, borderColor: couleurs.filet },
    second: { marginTop: espace.e2 },
    notePied: { color: couleurs.texte2, textAlign: 'center', marginTop: espace.e2 },
})
