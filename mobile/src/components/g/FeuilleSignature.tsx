/* Feuille unique Signer → Payer → Résultat (notes-g § 1, g-argent.html écrans 2 à 4,
   g-android-paiement.html) : UNE seule feuille, un état d'étape, glissement latéral
   de 350 ms d'une étape à l'autre, sans fermer ni rouvrir. Bloc montant toujours en
   tête (avec « soit X €, débité en francs CFA (XOF) »).
   · Signer : la logique (signature enregistrée, tracé, mémorisation, mode automatique)
     vit dans lib/signature-devis. « Mémoriser ma signature » est éteint à l'ouverture.
   · Payer : KkiapayModal (widget et règles de paiement inchangés) rend FeuillePaiement
     DANS cette feuille (mode intégré), le montant restant dû vient du serveur.
   · Résultat : même feuille, cran moyen.
   Une proposition de séjour (proposalId) se signe seule : l'appelant enchaîne ensuite. */

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native'
import Animated, { SlideInRight } from 'react-native-reanimated'
import { useNavigation } from '@react-navigation/native'
import SignatureCanvas, { type SignatureViewRef } from 'react-native-signature-canvas'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { usePaymentSettings } from '../../contexts/PaymentSettingsContext'
import { phraseConversion } from '../../lib/conversion'
import { telechargerDocument } from '../../lib/documents'
import { toast } from '../../lib/feedback'
import { issueAffichee, usePaiementSuivi } from '../../lib/paiement-suivi'
import { useAuth } from '../../contexts/AuthContext'
import { BlocPaiementSuivi } from './BlocPaiementSuivi'
import { langueActuelle } from '../../lib/dates'
import { formaterFcfa } from '../../lib/montant'
import { lireReglement } from '../../lib/reglement'
import { useSignatureDevis, type CibleSignature } from '../../lib/signature-devis'
import KkiapayModal from '../KkiapayModal'
import { Bouton } from './Bouton'
import { Feuille, PiedFeuille, useFeuille } from './Feuille'
import { BlocMontant, MOYENS_KKIAPAY, SuiviMoyen, type FeuillePaiementProps } from './FeuillePaiement'
import { Groupe, Ligne } from './Liste'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

type Etape = 'signer' | 'payer' | 'resultat'

export interface FeuilleSignatureProps extends CibleSignature {
    visible: boolean
    /** La feuille est fermée (geste, voile, retour système, « OK »). */
    onFermer: () => void
    /** Objet du bloc montant (« Devis Recherche ancestrale »). */
    objet: string
    reference?: string
    /** Montant du devis en XOF ; null → « Prix indisponible » ; absent (proposition sans total connu) → bloc masqué. */
    total?: number | null
    /** Devis du site : un paiement peut suivre la signature (sinon la feuille se contente de signer). */
    paiement?: { type: 'devis' | 'facture' }
    /** Présent : la feuille s'ouvre directement sur l'étape Payer (document déjà signé), avec ce reste dû en XOF. */
    reste?: number
    /** Signature enregistrée. `payer` : la feuille continue d'elle-même ; `fin` : rien d'autre à faire ici. */
    onSignee: (suite: 'payer' | 'fin') => void
    /** Réponse du serveur reçue après un paiement : l'appelant relit ses listes. */
    onPaye?: () => void
}

export function FeuilleSignature({
    visible, onFermer, objet, reference, total, paiement, reste, onSignee, onPaye, ...cible
}: FeuilleSignatureProps) {
    const { t } = useLang()
    const navigation = useNavigation()
    const { kkiapayEnabled, kkiapayPublicKey } = usePaymentSettings()
    const paiementEnApplication = kkiapayEnabled && !!kkiapayPublicKey

    const [choix, setChoix] = useState<'signer' | 'payer' | null>(null)
    const [resteFlux, setResteFlux] = useState<number | undefined>(undefined)
    const [depuisSignature, setDepuisSignature] = useState(false)
    const [resultat, setResultat] = useState<FeuillePaiementProps['resultat']>(undefined)
    const [moyenCle, setMoyenCle] = useState<string | null>(null)
    /* « Choisir un autre moyen » remonte la feuille de paiement : aucun moyen coché ; « Réessayer » garde le choix. */
    const [essai, setEssai] = useState(0)
    /* Paiement de CE document en vérification : la feuille montre la référence, plus le formulaire de paiement. */
    const { profile } = useAuth()
    const cibleSuivi = cible.documentId ? `devis:${cible.documentId}` : null
    const { suivi, relire, rafraichir, confirme, conclure } = usePaiementSuivi(profile?.id, cibleSuivi)

    /* L'étape se déduit de ce que l'appelant demande ; l'état n'est remis à zéro qu'à la fermeture. */
    const etape: Etape = resultat ? 'resultat' : choix ?? (reste !== undefined ? 'payer' : 'signer')
    const retourPayer = () => { setResultat(undefined); setChoix('payer') }
    const autreMoyen = () => { setMoyenCle(null); setEssai(n => n + 1); retourPayer() }
    const resteDu = resteFlux ?? reste ?? 0
    useEffect(() => {
        if (visible) return
        setChoix(null); setResteFlux(undefined); setDepuisSignature(false); setResultat(undefined); setMoyenCle(null)
    }, [visible])

    /* Retour sur un autre écran (échec ou abandon du paiement : KkiapayModal ouvre l'écran
       de résultat) : la feuille se retire, comme avant. */
    useEffect(() => {
        const abonnement = navigation.addListener('blur', () => { if (visible) onFermer() })
        return abonnement
    }, [navigation, visible, onFermer])

    /* Glissement latéral : seulement entre deux étapes, jamais à l'ouverture. */
    const cle = etape === 'signer' ? 'signer' : 'payer'
    const vue = useRef<string | null>(null)
    useEffect(() => { if (!visible) vue.current = null }, [visible])
    if (visible && vue.current === null) vue.current = cle
    const glisse = visible && vue.current !== cle

    const apresSignature = useCallback(async () => {
        if (!paiement || !cible.documentId) { onSignee('fin'); return }
        const r = await lireReglement(cible.documentId)
        if (r?.peut_payer && paiementEnApplication) {
            setResteFlux(r.reste_xof)
            setDepuisSignature(true)
            setChoix('payer')
            onSignee('payer')
        } else {
            onSignee('fin')
        }
    }, [paiement, cible.documentId, paiementEnApplication, onSignee])

    const resumePaiement = (transactionId: string) => {
        const moyen = MOYENS_KKIAPAY.find(m => m.cle === moyenCle)
        return [
            { libelle: t('Objet'), valeur: objet },
            ...(resteDu > 0 ? [{ libelle: t('Montant'), valeur: formaterFcfa(resteDu) ?? t('Prix indisponible') }] : []),
            ...(moyen ? [{ libelle: t('Moyen'), valeur: t(moyen.titre) }] : []),
            /* Le numéro du devis ou de la facture n'est pas la référence du paiement : deux lignes distinctes. */
            ...(reference ? [{ libelle: t('Document'), valeur: reference, mono: true }] : []),
            ...(transactionId ? [{ libelle: t('Référence'), valeur: transactionId, mono: true }] : []),
        ]
    }
    const regle = (transactionId: string) => setResultat({ etat: 'succes', resume: resumePaiement(transactionId), note: t('Votre reçu est dans Factures et devis, Réglées.') })

    /* Le serveur relit la transaction chez Kkiapay, contrôle le montant et solde le document comme le site.
       Verrou « en vérification » sur ce document : aucun second paiement tant qu'il n'a pas répondu. */
    const confirmerPaiement = async (transactionId: string) => {
        if (!cible.documentId) return
        const resume = resumePaiement(transactionId)
        setResultat({ etat: 'attente', titre: t('Vérification du paiement'), phrase: t('Nous confirmons votre paiement. Ne quittez pas cet écran.'), resume })
        const issue = await conclure({ order_id: cible.documentId, transaction_id: transactionId, service: objet })
        if (issue.etat === 'paye') regle(transactionId)
        else {
            const vu = issueAffichee(issue, transactionId)
            setResultat({
                etat: vu.etat, titre: vu.titre ? t(vu.titre) : undefined, phrase: vu.phrases.map(x => t(x)).join(' '), resume,
                ...(issue.etat === 'nouvel_essai' ? { onReessayer: retourPayer, onAutreMoyen: autreMoyen } : {}),
            })
        }
        onPaye?.()
    }
    /* Encaissé d'après le serveur à la relecture : résultat, jamais le formulaire de paiement. */
    const traite = useRef(confirme)
    useEffect(() => {
        if (!confirme || traite.current === confirme) return
        traite.current = confirme
        regle(confirme.transaction_id)
        onPaye?.()
    })

    const titre = etape === 'signer' ? t('Signer le devis') : etape === 'payer' ? t('Payer') : undefined
    const sousTitre = etape === 'signer'
        ? (paiement && paiementEnApplication ? t('Étape 1 sur 2 : signer, puis payer') : undefined)
        : etape === 'payer' && depuisSignature ? t('Étape 2 sur 2 : payer') : undefined

    return (
        <Feuille
            visible={visible}
            onFermer={onFermer}
            titre={titre}
            sousTitre={sousTitre}
            crans={etape === 'resultat' ? ['moyen'] : ['large']}
        >
            <Animated.View key={cle} entering={glisse ? SlideInRight.duration(350) : undefined}>
                {etape === 'signer' ? (
                    <ContenuSignature
                        cible={cible}
                        objet={objet}
                        reference={reference}
                        total={total}
                        onSignee={apresSignature}
                        onSigneeSimple={() => onSignee('fin')}
                        suitePaiement={!!paiement}
                    />
                ) : paiement && cible.documentId && suivi && !resultat ? (
                    <View style={styles.suivi}><BlocPaiementSuivi suivi={suivi} onActualiser={relire} /></View>
                ) : paiement && cible.documentId ? (
                    <SuiviMoyen.Provider value={setMoyenCle}>
                        <KkiapayModal
                            key={essai}
                            visible={visible}
                            amount={String(resteDu)}
                            serviceName={objet}
                            reference={reference}
                            conversion={phraseConversion(resteDu, t)}
                            data={JSON.stringify({ doc_id: cible.documentId, type: paiement.type })}
                            resultat={resultat}
                            /* Intégrée : la feuille reste ouverte quand le widget se referme.
                               Échec et abandon passent par l'écran de résultat (blur ci-dessus). */
                            onClose={() => {}}
                            onTransaction={confirmerPaiement}
                            cible={cibleSuivi ?? undefined}
                            referenceSuivi={cible.documentId}
                            onCancel={(initie) => { if (initie) rafraichir() }}
                        />
                    </SuiviMoyen.Provider>
                ) : null}
            </Animated.View>
        </Feuille>
    )
}

function ContenuSignature({ cible, objet, reference, total, onSignee, onSigneeSimple, suitePaiement }: {
    cible: CibleSignature
    objet: string
    reference?: string
    total?: number | null
    /** Flux avec paiement possible : lit ce que le serveur autorise, puis enchaîne. */
    onSignee: () => Promise<void>
    onSigneeSimple: () => void
    suitePaiement: boolean
}) {
    const { t } = useLang()
    const { bloquer } = useFeuille()
    const s = useSignatureDevis(cible, true)
    const canevas = useRef<SignatureViewRef>(null)
    const [suite, setSuite] = useState(false)
    const [pdf, setPdf] = useState(false)

    /* Dès que la signature est posée, la suite est lue une seule fois. « Utiliser ma
       signature » reste en chargement tant que le serveur n'a pas dit si un paiement suit. */
    const signalee = useRef(false)
    useEffect(() => {
        if (!s.signee || signalee.current) return
        signalee.current = true
        if (!suitePaiement) { onSigneeSimple(); return }
        setSuite(true)
        void onSignee().finally(() => setSuite(false))
    }, [s.signee, suitePaiement, onSignee, onSigneeSimple])

    const occupe = s.envoi || suite
    useEffect(() => {
        bloquer?.(occupe)
        return () => bloquer?.(false)
    }, [occupe, bloquer])

    const voirDevis = async () => {
        if (!cible.documentId) return
        setPdf(true)
        try {
            const r = await telechargerDocument(
                `${API_BASE}/api/mobile/invoices/${cible.documentId}/pdf?lang=${langueActuelle()}`,
                `Devis-${reference || cible.documentId}`,
            )
            if (!r.ok) toast(t('Téléchargement impossible'), t(r.erreur || 'Réessayez dans un instant.'))
            else if (!r.partage) toast(t('Devis enregistré'), t('Le document est sur votre téléphone.'))
        } finally { setPdf(false) }
    }

    const pied = s.chargement ? null : s.modeTrace ? (
        <Bouton
            libelle={t('Valider ma signature')}
            onPress={() => canevas.current?.readSignature()}
            chargement={occupe}
            plein
        />
    ) : s.signatureEnregistree ? (
        <>
            <Bouton libelle={t('Utiliser ma signature')} onPress={() => void s.signer(s.signatureEnregistree ?? undefined)} chargement={occupe} plein />
            <Bouton libelle={t('Signer à nouveau')} variante="neutre" desactive={occupe} onPress={() => s.setModeTrace(true)} plein style={styles.second} />
        </>
    ) : null

    return (
        <>
            {pied ? <PiedFeuille>{pied}</PiedFeuille> : null}
            {total !== undefined ? (
                <BlocMontant objet={objet} reference={reference} total={total} conversion={phraseConversion(total, t)} />
            ) : null}
            {cible.documentId ? (
                <Bouton libelle={t('Voir le devis (PDF)')} variante="texte" chargement={pdf} onPress={() => void voirDevis()} style={styles.voir} />
            ) : null}

            {s.chargement ? (
                <View style={styles.centre}><ActivityIndicator color={couleurs.action} accessibilityLabel={t('Chargement')} /></View>
            ) : s.modeTrace ? (
                <>
                    <Text style={[texte.sous, styles.gris, styles.intitule]}>{t('Signez dans le cadre, comme sur papier.')}</Text>
                    <View style={styles.cadre}>
                        <SignatureCanvas
                            ref={canevas}
                            onOK={(sig: string) => void s.signer(sig)}
                            onEmpty={() => toast(t('Signature vide'), t('Tracez votre signature avant de valider.'))}
                            descriptionText=""
                            clearText=""
                            confirmText=""
                            webStyle={`
                                .m-signature-pad { box-shadow: none; border: none; margin: 0; }
                                .m-signature-pad--body { border: none; }
                                .m-signature-pad--footer { display: none; }
                                body, html { background: #FFFFFF; margin: 0; padding: 0; }
                            `}
                            backgroundColor="#FFFFFF"
                            penColor={couleurs.texte}
                            imageType="image/png"
                        />
                    </View>
                    <Bouton libelle={t('Effacer')} variante="texte" onPress={() => canevas.current?.clearSignature()} style={styles.effacer} />
                    <Groupe>
                        <Ligne
                            type="interrupteur"
                            titre={t('Mémoriser ma signature')}
                            sous={t('Pour vos prochains devis')}
                            coche={s.memoriser}
                            onPress={() => s.setMemoriser(!s.memoriser)}
                        />
                    </Groupe>
                </>
            ) : s.signatureEnregistree ? (
                <>
                    <Text style={[texte.sous, styles.gris, styles.intitule]}>{t('Votre signature enregistrée')}</Text>
                    <View style={styles.apercu}>
                        <Image source={{ uri: s.signatureEnregistree }} style={styles.image} resizeMode="contain" accessibilityLabel={t('Votre signature enregistrée')} />
                    </View>
                </>
            ) : null}

            <Text style={[texte.note, styles.gris, styles.mention]}>
                {t('Votre signature vaut acceptation du devis et de son montant. Elle est horodatée et conservée avec le devis.')}
            </Text>
        </>
    )
}

const styles = StyleSheet.create({
    suivi: { paddingTop: espace.e2 },
    centre: { paddingVertical: espace.e8, alignItems: 'center' },
    gris: { color: couleurs.texte2 },
    voir: { alignSelf: 'flex-start', marginTop: espace.e1 },
    intitule: { marginTop: espace.e5, marginBottom: espace.e2 },
    cadre: { height: 200, borderRadius: rayons.tuile, overflow: 'hidden', borderWidth: 1, borderColor: couleurs.contour, backgroundColor: couleurs.surface },
    effacer: { alignSelf: 'flex-end' },
    apercu: { backgroundColor: couleurs.surfaceVariante, borderRadius: rayons.tuile, padding: espace.e4 },
    image: { width: '100%', height: 120 },
    second: { marginTop: espace.e2 },
    mention: { marginTop: espace.e5 },
})
