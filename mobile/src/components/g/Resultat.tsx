/* Résultat de paiement, modèle unique (notes-g § 12.1, g-android-paiement.html).
   succès / attente / échec : rond + titre + phrase, résumé Objet-Montant-Moyen-
   Référence, puis l'action et la SORTIE, toujours présente et toujours en dernier.
   · ResultatContenu : dans la feuille de paiement (cran moyen).
   · EcranResultat : plein écran, seulement au retour de la page sécurisée hors de l'app.
   Haptique : succès ou erreur, une fois. La coche se pose une fois (ressort « petit »). */

import React, { useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { couleurs, espace, mouvement, rayons, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { Bouton } from './Bouton'
import { Picto } from './Picto'

/** « annule » : fenêtre de paiement fermée ; rond neutre, pas la croix rouge de l'échec. Sans `onReessayer`
    (paiement lancé, il peut encore arriver) : « OK », jamais une invitation à repayer. */
export type EtatResultat = 'succes' | 'attente' | 'echec' | 'annule'

export interface LigneResume { libelle: string; valeur: string; mono?: boolean }

export interface ResultatProps {
    etat: EtatResultat
    titre?: string
    phrase?: string
    /** Objet, Montant, Moyen, Facture ou Référence. */
    resume: LigneResume[]
    /** Succès / attente : « OK » ferme sans rien annuler. Échec : « Fermer ». */
    onFermer: () => void
    onReessayer?: () => void
    onAutreMoyen?: () => void
    /** Succès : « Votre facture part par e-mail. » */
    note?: string
    /** Succès / attente : action qui suit (« Suivre ma commande »), posée avant la sortie « OK ».
        Échec : action qui lève le blocage (« Mon profil »), posée en premier. */
    action?: { libelle: string; onPress: () => void }
    /** Échec : recours humain (« Appeler l'agence »), après « Réessayer ». */
    recours?: { libelle: string; onPress: () => void }
}

const DEFAUTS: Record<EtatResultat, { titre: string; phrase: string }> = {
    succes: { titre: 'Paiement reçu', phrase: 'Votre règlement est enregistré. Notre équipe prend le relais.' },
    attente: { titre: 'Paiement en cours de vérification', phrase: 'Nous attendons la confirmation du service de paiement.' },
    echec: { titre: 'Paiement non abouti', phrase: 'Le paiement n’a pas pu être finalisé.' },
    annule: { titre: 'Paiement interrompu', phrase: 'Si vous avez validé sur votre téléphone, il apparaîtra sous quelques minutes.' },
}

export function ResultatContenu({ etat, titre, phrase, resume, onFermer, onReessayer, onAutreMoyen, note, action, recours }: ResultatProps) {
    const { t } = useLang()
    const echelle = useSharedValue(0.6)
    useEffect(() => {
        echelle.value = withSpring(1, mouvement.ressorts.petit)
        if (etat === 'succes') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
        if (etat === 'echec') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {})
    }, [etat, echelle])
    const styleRond = useAnimatedStyle(() => ({ transform: [{ scale: echelle.value }] }))

    const rond = etat === 'succes'
        ? { fond: couleurs.action, encre: couleurs.surAction, picto: 'coche' as const }
        : etat === 'attente'
            ? { fond: couleurs.attente, encre: couleurs.surAttente, picto: 'horloge' as const }
            : etat === 'annule'
                ? { fond: couleurs.surfaceVariante, encre: couleurs.texte, picto: 'info' as const }
                : { fond: couleurs.erreur, encre: couleurs.surEncre, picto: 'croix' as const }
    const tt = titre ?? t(DEFAUTS[etat].titre)
    const pp = phrase ?? t(DEFAUTS[etat].phrase)

    return (
        <View style={styles.contenu}>
            <View
                style={styles.tete}
                accessible
                accessibilityRole={etat === 'echec' ? 'alert' : 'text'}
                accessibilityLiveRegion={etat === 'echec' ? 'assertive' : 'polite'}
                accessibilityLabel={`${tt}. ${pp}`}
            >
                <Animated.View style={[styles.rond, { backgroundColor: rond.fond }, styleRond]}>
                    <Picto name={rond.picto} size={32} color={rond.encre} strokeWidth={2.2} />
                </Animated.View>
                <Text style={[texte.titreFort, styles.centre, styles.encre]}>{tt}</Text>
                <Text style={[texte.sous, styles.centre, styles.gris]}>{pp}</Text>
            </View>

            <View style={styles.resume}>
                {resume.map((l, i) => (
                    <View key={l.libelle} style={[styles.ligne, i > 0 && styles.filet]} accessible accessibilityLabel={`${l.libelle} : ${l.valeur}`}>
                        <Text style={[texte.corps, styles.encre]}>{l.libelle}</Text>
                        <Text style={[l.mono ? texte.mono : texte.corps, styles.encre, styles.valeur]} numberOfLines={2}>{l.valeur}</Text>
                    </View>
                ))}
            </View>

            <View style={styles.actions}>
                {etat === 'echec' || (etat === 'annule' && onReessayer) ? (
                    <>
                        {/* Échec que seul le client peut lever (ex. compte sans e-mail) : son action passe en premier. */}
                        {action ? <Bouton libelle={action.libelle} onPress={action.onPress} plein /> : null}
                        {onReessayer ? <Bouton libelle={t('Réessayer le paiement')} onPress={onReessayer} plein /> : null}
                        {onAutreMoyen ? <Bouton libelle={t('Choisir un autre moyen')} variante="neutre" onPress={onAutreMoyen} plein /> : null}
                        {recours ? <Bouton libelle={recours.libelle} variante="neutre" onPress={recours.onPress} plein /> : null}
                        <Bouton libelle={t('Fermer')} variante="texte" onPress={onFermer} />
                    </>
                ) : (
                    <>
                        {action ? <Bouton libelle={action.libelle} onPress={action.onPress} plein /> : null}
                        <Bouton libelle="OK" variante={action ? 'texte' : 'action'} onPress={onFermer} plein={!action} note={note} />
                    </>
                )}
            </View>
        </View>
    )
}

export function EcranResultat(props: ResultatProps) {
    const insets = useSafeAreaInsets()
    return (
        <View style={[styles.ecran, { paddingTop: insets.top + espace.e10, paddingBottom: insets.bottom + espace.e4 }]}>
            <ResultatContenu {...props} />
        </View>
    )
}

const styles = StyleSheet.create({
    contenu: { gap: espace.e5 },
    tete: { alignItems: 'center', gap: espace.e2, paddingHorizontal: espace.e2, paddingTop: espace.e2 },
    rond: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: espace.e2 },
    centre: { textAlign: 'center' },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    resume: { backgroundColor: couleurs.surfaceVariante, borderRadius: rayons.tuile, paddingHorizontal: espace.e4 },
    ligne: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: espace.e4, paddingVertical: espace.e2 },
    filet: { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: couleurs.filet },
    valeur: { flexShrink: 1, textAlign: 'right' },
    actions: { gap: espace.e2 },
    ecran: { flex: 1, backgroundColor: couleurs.surface, paddingHorizontal: espace.e4, justifyContent: 'space-between' },
})
