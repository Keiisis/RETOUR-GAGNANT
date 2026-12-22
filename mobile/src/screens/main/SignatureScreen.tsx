/* Ma signature (carte-g n° 47, ge-signature.html) : Compte → Factures et devis → « Ma signature ».
   Page de réglage native : aperçu du paraphe (date de mise à jour), réglage « Comportement par
   défaut » en ligne à valeur (s'ouvre sur les trois choix, rien d'imposé), puis « Modifier la
   signature » (feuille de tracé, action collée au bas) et « Supprimer la signature » en rouge,
   confirmée. Tracé trop court : la raison s'écrit sous le cadre. Route /api/mobile/signature. */
import React, { useEffect, useRef, useState } from 'react'
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import SignatureCanvas, { type SignatureViewRef } from 'react-native-signature-canvas'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Bouton } from '../../components/g/Bouton'
import { Entete } from '../../components/g/Entete'
import { EtatErreur, SqueletteListe } from '../../components/g/Etats'
import { Feuille } from '../../components/g/Feuille'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { authHeaders } from '../../config/api'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { dateLongue } from '../../lib/dates'
import { confirm, toast } from '../../lib/feedback'
import { fetchWithTimeout, phraseRefus } from '../../lib/fetch'
import { aEnMemoire, avecMemoire, cleDuClient, ecrireMemoire, etatMemorise, oublierMemoire } from '../../lib/memoire'
import type { RootStackParamList } from '../../navigation/AppNavigator'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

type Nav = NativeStackNavigationProp<RootStackParamList, 'Signature'>
type AutoSign = 'ask' | 'auto' | 'never'
interface SignatureServeur { id?: string; signature_data: string; auto_sign: AutoSign; updated_at?: string }

const CHOIX: { cle: AutoSign; libelle: string; detail: string }[] = [
    { cle: 'ask', libelle: 'Me demander', detail: 'Confirmation requise pour chaque document.' },
    { cle: 'auto', libelle: 'Apposer automatiquement', detail: 'Vos documents seront signés sans confirmation.' },
    { cle: 'never', libelle: 'Ne pas signer automatiquement', detail: 'Vous devrez signer manuellement à chaque fois.' },
]

export default function SignatureScreen({ navigation }: { navigation: Nav }) {
    const { t } = useLang()
    const { profile } = useAuth()
    const cle = cleDuClient(profile?.id, 'signature')
    const [sig, setSig] = useState<SignatureServeur | null>(() => etatMemorise<SignatureServeur | null>(cle, null))
    const [chargement, setChargement] = useState(() => !aEnMemoire(cle))
    const [erreur, setErreur] = useState(false)
    const [trace, setTrace] = useState(false)
    const [choix, setChoix] = useState(false)
    const [envoi, setEnvoi] = useState(false)
    const [raisonTrace, setRaisonTrace] = useState<string | null>(null)
    const canevas = useRef<SignatureViewRef>(null)

    const charger = async () => {
        if (!profile) { setChargement(false); return }
        const r = await avecMemoire<SignatureServeur>(cle, async () => {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/signature`, { timeoutMs: 8000, headers: { ...(await authHeaders()) } })
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const data = await res.json().catch(() => ({}))
            /* Aucune signature côté serveur : effacer la mémoire, sinon un paraphe supprimé resterait affiché. */
            if (!data.signature) { oublierMemoire(cle); setSig(null); return null }
            return data.signature as SignatureServeur
        }, v => setSig(v))
        setErreur(!r.ok && !!r.erreur && r.erreur !== 'Réponse vide')
        setChargement(false)
    }
    useEffect(() => { void charger() }, [profile]) // relu quand le compte change

    const enregistrer = async (donnee: string) => {
        if (!donnee || donnee.length < 200) { setRaisonTrace(t('Dessinez une signature plus complète.')); return }
        setEnvoi(true)
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/signature`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeaders()) }, timeoutMs: 12000,
                body: JSON.stringify({ signature_data: donnee, auto_sign: sig?.auto_sign ?? 'ask' }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok || !data.signature) {
                if (__DEV__) console.warn('[Signature] enregistrement', res.status, data?.error)
                toast(t('Erreur'), t(phraseRefus(res.status === 403 ? 0 : res.status, data?.code) ?? 'Impossible d’enregistrer la signature.'))
                return
            }
            setSig(data.signature)
            ecrireMemoire(cle, data.signature)
            setTrace(false)
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
            toast(t('Signature enregistrée'), undefined, 'success')
        } catch {
            toast(t('Erreur'), t('Impossible d’enregistrer la signature.'))
        } finally { setEnvoi(false) }
    }

    const changerReglage = async (suivant: AutoSign) => {
        setChoix(false)
        if (!sig || suivant === sig.auto_sign) return
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/signature`, {
                method: 'PATCH', headers: { 'Content-Type': 'application/json', ...(await authHeaders()) }, timeoutMs: 8000,
                body: JSON.stringify({ auto_sign: suivant }),
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok && data.signature) { setSig(data.signature); ecrireMemoire(cle, data.signature); return }
            if (__DEV__) console.warn('[Signature] réglage', res.status, data?.error)
            toast(t('Réglage non enregistré'), t(phraseRefus(res.status === 403 ? 0 : res.status, data?.code) ?? 'Réessayez dans un instant.'))
        } catch {
            toast(t('Réglage non enregistré'), t('Vérifiez votre connexion et réessayez.'))
        }
    }

    const supprimer = () => confirm({
        title: t('Supprimer la signature'),
        message: t('Voulez-vous vraiment supprimer votre signature enregistrée ?'),
        confirmLabel: t('Supprimer'),
        cancelLabel: t('Annuler'),
        destructive: true,
        onConfirm: async () => {
            try {
                const res = await fetchWithTimeout(`${API_BASE}/api/mobile/signature`, { method: 'DELETE', timeoutMs: 8000, headers: { ...(await authHeaders()) } })
                if (!res.ok) { toast(t('Suppression impossible'), t('Réessayez dans un instant.')); return }
                setSig(null)
                oublierMemoire(cle)
                toast(t('Signature supprimée'), undefined, 'success')
            } catch {
                toast(t('Suppression impossible'), t('Vérifiez votre connexion et réessayez.'))
            }
        },
    })

    const reglage = CHOIX.find(c => c.cle === (sig?.auto_sign ?? 'ask')) ?? CHOIX[0]
    const maj = sig?.updated_at ? dateLongue(new Date(sig.updated_at), { day: 'numeric', month: 'long', year: 'numeric' }) : null

    return (
        <View style={styles.ecran}>
            <Entete mode="poussee" titre={t('Ma signature')} onRetour={navigation.goBack} />
            {chargement ? (
                <View style={styles.marges}><SqueletteListe n={3} /></View>
            ) : erreur && !sig ? (
                <EtatErreur phrase={t('Votre signature ne se charge pas pour le moment.')} onReessayer={() => { setChargement(true); void charger() }} />
            ) : (
                <ScrollView contentContainerStyle={{ paddingBottom: espace.e10 }}>
                    {sig ? (
                        <>
                            <Section pied={t('Utilisée pour signer factures, devis et documents officiels.')}>
                                <View style={styles.apercu}>
                                    <Image source={{ uri: sig.signature_data }} style={styles.image} resizeMode="contain" accessibilityLabel={t('Votre signature enregistrée')} />
                                    {maj ? <Text style={[texte.note, styles.gris]}>{t('Mise à jour le')} {maj}</Text> : null}
                                </View>
                            </Section>
                            <Section pied={t(reglage.detail)}>
                                <Groupe>
                                    <Ligne titre={t('Comportement par défaut')} valeur={t(reglage.libelle)} onPress={() => setChoix(true)} />
                                </Groupe>
                            </Section>
                            <Section>
                                <Groupe>
                                    <Ligne titre={t('Modifier la signature')} picto="stylo" onPress={() => { setRaisonTrace(null); setTrace(true) }} />
                                    <Ligne titre={t('Supprimer la signature')} picto="effacer" onPress={supprimer} danger />
                                </Groupe>
                            </Section>
                        </>
                    ) : (
                        <View style={styles.vide}>
                            <Text style={[texte.titreFort, styles.encre]}>{t('Aucune signature enregistrée')}</Text>
                            <Text style={[texte.sous, styles.gris]}>{t('Enregistrez votre paraphe une fois : il vous sera proposé pour signer vos devis.')}</Text>
                            <Bouton libelle={t('Dessiner ma signature')} picto="stylo" onPress={() => { setRaisonTrace(null); setTrace(true) }} />
                        </View>
                    )}
                </ScrollView>
            )}

            <Feuille visible={choix} onFermer={() => setChoix(false)} titre={t('Comportement par défaut')} crans={['moyen']}>
                <Groupe role="radiogroup" libelle={t('Comportement par défaut')} style={styles.groupeFeuille}>
                    {CHOIX.map(c => (
                        <Ligne key={c.cle} type="radio" titre={t(c.libelle)} sous={t(c.detail)} coche={c.cle === reglage.cle} onPress={() => void changerReglage(c.cle)} />
                    ))}
                </Groupe>
            </Feuille>

            <Feuille
                visible={trace}
                onFermer={() => setTrace(false)}
                titre={t('Dessinez votre signature')}
                sousTitre={t('Tracez votre paraphe dans le cadre ci-dessous, comme sur un document papier.')}
                crans={['large']}
                fermable={!envoi}
                pied={<Bouton libelle={t('Enregistrer la signature')} chargement={envoi} onPress={() => canevas.current?.readSignature()} plein />}
            >
                <View style={[styles.cadre, !!raisonTrace && styles.cadreErreur]}>
                    <SignatureCanvas
                        ref={canevas}
                        onOK={(d: string) => void enregistrer(d)}
                        onEmpty={() => setRaisonTrace(t('Tracez votre signature avant d’enregistrer.'))}
                        onBegin={() => setRaisonTrace(null)}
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
                        autoClear={false}
                    />
                </View>
                {raisonTrace ? <Text style={[texte.note, styles.erreur]} accessibilityLiveRegion="polite">{raisonTrace}</Text> : null}
                <Bouton libelle={t('Effacer')} variante="texte" onPress={() => { canevas.current?.clearSignature(); setRaisonTrace(null) }} style={styles.effacer} />
            </Feuille>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge, marginTop: espace.e2 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    erreur: { color: couleurs.erreurTexte, marginTop: espace.e2 },
    apercu: { backgroundColor: couleurs.surface, borderRadius: rayons.groupe, padding: espace.e5, gap: espace.e2 },
    image: { width: '100%', height: 120 },
    vide: { margin: espace.marge, padding: espace.e5, gap: espace.e3, backgroundColor: couleurs.surface, borderRadius: rayons.groupe },
    groupeFeuille: { backgroundColor: couleurs.surfaceVariante },
    cadre: { height: 220, borderRadius: rayons.tuile, overflow: 'hidden', borderWidth: 1, borderColor: couleurs.contour, backgroundColor: couleurs.surface, marginTop: espace.e2 },
    cadreErreur: { borderWidth: 2, borderColor: couleurs.erreur },
    effacer: { alignSelf: 'flex-end' },
})
