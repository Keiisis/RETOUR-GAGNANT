/* Retours à l'utilisateur, canon G (Android M3) — monté une fois au-dessus du navigateur.
   · Message passager = barre d'information M3 (snackbar) : surface inverse (encre), en bas,
     au-dessus de la barre de navigation ; action texte facultative (« Annuler ») ; annoncée par
     le lecteur d'écran sans voler le focus ; 4 s, 8 s quand elle porte une action.
   · Confirmation = boîte de dialogue M3 (AlertDialog) : titre qui dit l'action, phrase, actions
     texte alignées à droite ; l'action destructive est écrite en rouge. Plus de liseré
     tricolore ni de pilules 50/50.
   · Choix d'une action (photo, source) = feuille du bas du canon, lignes simples.

   Visibilité au-dessus des fenêtres modales :
   · une `Feuille` ouverte (Modal RN, fenêtre à part) héberge la barre d'information : sans cela
     une erreur émise sous une feuille restait cachée derrière elle (Android et iOS) ;
   · iOS : un Modal monté à la racine ne se présente pas au-dessus d'un écran natif modal
     (formSheet, fullScreenModal) ; la barre passe donc par `FullWindowOverlay`
     (react-native-screens), la confirmation par l'alerte système et le choix par la feuille
     d'actions système, présentées par iOS au-dessus de tout. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, ActionSheetIOS, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FullWindowOverlay } from 'react-native-screens'
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { couleurs, espace, estIOS, mouvement, rayons, texte } from '../config/theme'
import { useLang } from '../contexts/LangContext'
import { ContexteRetours, registerFeedback, type ChooseOptions, type ConfirmOptions, type ToastOptions, type ToastTone, type ValeurRetours } from '../lib/feedback'
import { Bouton } from './g/Bouton'
import { Feuille } from './g/Feuille'
import { Groupe, Ligne } from './g/Liste'
import { Picto, type NomPicto } from './g/Picto'

const PICTO: Record<ToastTone, NomPicto | null> = { success: 'coche', danger: 'info', warning: 'info', neutral: null }
const TEINTE: Record<ToastTone, string> = { success: couleurs.vertSurEncre, danger: couleurs.surEncre, warning: couleurs.attente, neutral: couleurs.surEncre2 }

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
    const insets = useSafeAreaInsets()
    const { t } = useLang()
    const [message, setMessage] = useState<ToastOptions | null>(null)
    const [confirmation, setConfirmation] = useState<ConfirmOptions | null>(null)
    const [choix, setChoix] = useState<ChooseOptions | null>(null)
    const [occupe, setOccupe] = useState(false)
    const [hotes, setHotes] = useState<number[]>([])
    const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null)
    const y = useSharedValue(120)

    const effacer = useCallback(() => setMessage(null), [])
    const masquer = useCallback(() => {
        if (minuterie.current) { clearTimeout(minuterie.current); minuterie.current = null }
        y.value = withTiming(120, { duration: mouvement.durees.sortie }, fini => { if (fini) runOnJS(effacer)() })
    }, [effacer, y])
    const montrer = useCallback((o: ToastOptions) => {
        if (minuterie.current) clearTimeout(minuterie.current)
        setMessage(o)
        y.value = withSpring(0, mouvement.ressorts.partie)
        AccessibilityInfo.announceForAccessibility?.(o.message ? `${o.title}. ${o.message}` : o.title)
        minuterie.current = setTimeout(masquer, o.action ? 8000 : 4000)
    }, [masquer, y])

    /* iOS : alerte et feuille d'actions du système, présentées au-dessus des écrans natifs modaux. */
    const confirmer = useCallback((o: ConfirmOptions) => {
        if (!estIOS) { setConfirmation(o); return }
        Alert.alert(o.title, o.message, [
            { text: o.cancelLabel || t('Annuler'), style: 'cancel', onPress: o.onCancel },
            { text: o.confirmLabel || t('Confirmer'), style: o.destructive ? 'destructive' : 'default', onPress: () => { void o.onConfirm() } },
        ])
    }, [t])
    const choisir = useCallback((o: ChooseOptions) => {
        if (!estIOS) { setChoix(o); return }
        const libelles = [...o.options.map(x => x.label), o.cancelLabel || t('Annuler')]
        const rouge = o.options.map((x, i) => (x.destructive ? i : -1)).filter(i => i >= 0)
        ActionSheetIOS.showActionSheetWithOptions(
            { title: o.title, message: o.message, options: libelles, cancelButtonIndex: libelles.length - 1, destructiveButtonIndex: rouge },
            i => { if (i < o.options.length) void o.options[i].onPress() },
        )
    }, [t])

    useEffect(() => {
        registerFeedback({ toast: montrer, confirm: confirmer, choose: choisir })
        return () => { registerFeedback(null); if (minuterie.current) clearTimeout(minuterie.current) }
    }, [montrer, confirmer, choisir])

    const styleBarre = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }))

    const fermerConfirmation = useCallback(() => { setConfirmation(null); setOccupe(false) }, [])
    const annuler = () => { confirmation?.onCancel?.(); fermerConfirmation() }
    const valider = async () => {
        if (!confirmation || occupe) return
        setOccupe(true)
        try { await confirmation.onConfirm() } finally { fermerConfirmation() }
    }

    const ton = message?.tone ?? 'neutral'
    const picto = PICTO[ton]

    const barre = useCallback((bas: number) => (message ? (
        <Animated.View pointerEvents="box-none" style={[styles.barreZone, { bottom: bas }, styleBarre]}>
            <View style={styles.barre} accessibilityRole="alert" accessibilityLiveRegion="polite">
                {picto ? <Picto name={picto} size={20} color={TEINTE[ton]} strokeWidth={2} /> : null}
                <Pressable onPress={masquer} accessibilityRole="button" accessibilityHint={t('Masquer')} style={styles.textes}>
                    <Text style={[texte.corpsFort, styles.surEncre]} numberOfLines={2}>{message.title}</Text>
                    {message.message ? <Text style={[texte.sous, styles.surEncre2]} numberOfLines={4}>{message.message}</Text> : null}
                </Pressable>
                {message.action ? (
                    <Pressable
                        onPress={() => { message.action?.onPress(); masquer() }}
                        accessibilityRole="button"
                        android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
                        style={styles.actionBarre}
                    >
                        <Text style={[texte.bouton, { color: couleurs.vertSurEncre }]}>{message.action.libelle}</Text>
                    </Pressable>
                ) : null}
            </View>
        </Animated.View>
    ) : null), [message, picto, ton, styleBarre, masquer, t])

    const ouvrirHote = useCallback((id: number) => {
        setHotes(h => [...h.filter(x => x !== id), id])
        return () => setHotes(h => h.filter(x => x !== id))
    }, [])
    const hoteActif = hotes.length ? hotes[hotes.length - 1] : null
    const valeur = useMemo<ValeurRetours>(() => ({ hoteActif, ouvrirHote, barre }), [hoteActif, ouvrirHote, barre])

    /* Racine : au-dessus de la barre d'onglets. Une feuille ouverte rend la barre elle-même. */
    const barreRacine = message && hoteActif === null ? barre(insets.bottom + 88) : null

    return (
        <ContexteRetours.Provider value={valeur}>
            {children}

            {barreRacine && estIOS ? <FullWindowOverlay>{barreRacine}</FullWindowOverlay> : barreRacine}

            {estIOS ? null : (
                <Modal visible={!!confirmation} transparent animationType="fade" statusBarTranslucent onRequestClose={annuler}>
                    <View style={styles.voile}>
                        <Pressable style={StyleSheet.absoluteFill} onPress={occupe ? undefined : annuler} accessible={false} importantForAccessibility="no" />
                        <View style={styles.dialogue} accessibilityViewIsModal>
                            <Text style={[texte.titreFort, styles.encre]} accessibilityRole="header">{confirmation?.title}</Text>
                            {confirmation?.message ? <Text style={[texte.corps, styles.gris]}>{confirmation.message}</Text> : null}
                            <View style={styles.actions}>
                                <Pressable onPress={annuler} disabled={occupe} accessibilityRole="button" android_ripple={{ color: couleurs.presse }} style={styles.actionTexte}>
                                    <Text style={[texte.bouton, { color: couleurs.actionTexte }]}>{confirmation?.cancelLabel || t('Annuler')}</Text>
                                </Pressable>
                                <Pressable
                                    onPress={() => void valider()}
                                    disabled={occupe}
                                    accessibilityRole="button"
                                    accessibilityState={{ busy: occupe }}
                                    android_ripple={{ color: couleurs.presse }}
                                    style={[styles.actionTexte, occupe && styles.occupe]}
                                >
                                    <Text style={[texte.bouton, { color: confirmation?.destructive ? couleurs.erreurTexte : couleurs.actionTexte }]}>
                                        {confirmation?.confirmLabel || t('Confirmer')}
                                    </Text>
                                </Pressable>
                            </View>
                        </View>
                    </View>
                </Modal>
            )}

            {estIOS ? null : (
                <Feuille visible={!!choix} onFermer={() => setChoix(null)} titre={choix?.title} sousTitre={choix?.message} crans={['moyen']}>
                    <Groupe style={styles.groupe}>
                        {(choix?.options ?? []).map(o => (
                            <Ligne key={o.label} titre={o.label} danger={o.destructive} onPress={() => { setChoix(null); void o.onPress() }} />
                        ))}
                    </Groupe>
                    <Bouton libelle={choix?.cancelLabel || t('Annuler')} variante="texte" onPress={() => setChoix(null)} style={styles.annulerChoix} />
                </Feuille>
            )}
        </ContexteRetours.Provider>
    )
}

const styles = StyleSheet.create({
    barreZone: { position: 'absolute', left: espace.marge, right: espace.marge, zIndex: 9999, elevation: 9999 },
    barre: {
        flexDirection: 'row', alignItems: 'center', gap: espace.e3, minHeight: 48,
        backgroundColor: couleurs.encre2, borderRadius: rayons.petit / 2 + 2, paddingLeft: espace.e4, paddingRight: espace.e2, paddingVertical: espace.e2,
    },
    textes: { flex: 1, paddingVertical: espace.e1 },
    actionBarre: { minHeight: 48, justifyContent: 'center', paddingHorizontal: espace.e3, borderRadius: rayons.pilule },
    surEncre: { color: couleurs.surEncre },
    surEncre2: { color: couleurs.surEncre2 },
    voile: { flex: 1, backgroundColor: couleurs.voile, alignItems: 'center', justifyContent: 'center', padding: espace.e6 },
    dialogue: { alignSelf: 'stretch', maxWidth: 560, backgroundColor: couleurs.surface, borderRadius: rayons.feuille, padding: espace.e6, gap: espace.e4 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: espace.e2, marginTop: espace.e2 },
    actionTexte: { minHeight: 48, justifyContent: 'center', paddingHorizontal: espace.e3, borderRadius: rayons.pilule },
    occupe: { opacity: 0.5 },
    groupe: { backgroundColor: couleurs.surfaceVariante },
    annulerChoix: { marginTop: espace.e3 },
})
