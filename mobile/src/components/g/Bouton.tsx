/* Boutons du canon G.
   · Bouton « action » : vert plein, UNE action par écran (and-bouton--plein).
   · « tonal » : action secondaire (and-bouton--tonal). « texte » : Annuler, Fermer
     (and-bouton--texte) ; « texte-encre » : le même sur fond encre. « neutre » : contour, choix de repli (« Choisir un autre moyen »).
   · Inactif : la raison s'écrit DESSOUS et se lit avec le bouton (accessibilityHint),
     jamais un bouton grisé muet.
   · BoutonRond : icône seule 48 dp (44 pt iOS), toujours un libellé lu.
   · Avatar : initiales du client, ouvre le Compte. */

import React, { useRef } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { cibles, couleurs, espace, polices, rayons, texte } from '../../config/theme'
import { Picto, type NomPicto } from './Picto'
import { Pastille } from './Badge'

type Variante = 'action' | 'tonal' | 'texte' | 'texte-encre' | 'neutre'

export interface BoutonProps {
    libelle: string
    onPress?: () => void
    variante?: Variante
    /** Inactif : écrire pourquoi dans `raison`. */
    desactive?: boolean
    raison?: string
    /** Note sous le bouton quand il est actif (conditions, délai). */
    note?: string
    chargement?: boolean
    picto?: NomPicto
    plein?: boolean
    style?: StyleProp<ViewStyle>
    accessibilityLabel?: string
}

const TEINTES: Record<Variante, { fond: string; texte: string; bord?: string }> = {
    action: { fond: couleurs.action, texte: couleurs.surAction },
    tonal: { fond: couleurs.actionTonal, texte: couleurs.texte },
    texte: { fond: 'transparent', texte: couleurs.actionTexte },
    'texte-encre': { fond: 'transparent', texte: couleurs.vertSurEncre },
    neutre: { fond: couleurs.surface, texte: couleurs.texte, bord: couleurs.contour },
}

export function Bouton({
    libelle, onPress, variante = 'action', desactive = false, raison, note, chargement = false,
    picto, plein = false, style, accessibilityLabel,
}: BoutonProps) {
    const inactif = desactive || chargement
    const t = TEINTES[variante]
    const texteSeul = variante === 'texte' || variante === 'texte-encre'
    const fond = inactif && !texteSeul ? couleurs.inactif : t.fond
    const encre = inactif ? couleurs.inactifTexte : t.texte
    const dessous = desactive && raison ? raison : note
    /* Verrou SYNCHRONE : deux appuis avant le rendu suivant (où `chargement` passe à vrai) lançaient deux
       fois l'action (deux commandes Fa ou Permis, deux réservations). Un second appui dans la demi-seconde est ignoré. */
    const dernierAppui = useRef(0)
    const appuyer = () => {
        const maintenant = Date.now()
        if (maintenant - dernierAppui.current < 600) return
        dernierAppui.current = maintenant
        onPress?.()
    }
    return (
        <View style={[plein && styles.plein, style]}>
            <Pressable
                onPress={inactif || !onPress ? undefined : appuyer}
                disabled={inactif}
                accessibilityRole="button"
                accessibilityLabel={accessibilityLabel ?? libelle}
                accessibilityHint={desactive && raison ? raison : undefined}
                accessibilityState={{ disabled: inactif, busy: chargement }}
                android_ripple={inactif ? undefined : { color: couleurs.presse }}
                style={({ pressed }) => [
                    styles.base,
                    texteSeul && styles.texteSeul,
                    { backgroundColor: fond, borderColor: inactif ? 'transparent' : t.bord ?? 'transparent' },
                    pressed && !inactif && styles.presse,
                ]}
            >
                {chargement ? (
                    <ActivityIndicator color={encre} />
                ) : (
                    <>
                        {picto ? <Picto name={picto} size={18} color={encre} /> : null}
                        <Text style={[texte.bouton, { color: encre }]} numberOfLines={2}>{libelle}</Text>
                    </>
                )}
            </Pressable>
            {dessous ? <Text style={[texte.note, styles.dessous]}>{dessous}</Text> : null}
        </View>
    )
}

export function BoutonRond({
    picto, libelle, onPress, onLongPress, couleur = couleurs.texte, pastille, surPhoto = false,
}: {
    picto: NomPicto
    /** Lu par TalkBack / VoiceOver. */
    libelle: string
    onPress?: () => void
    onLongPress?: () => void
    couleur?: string
    /** Compteur rouge de non-lus : ajouté au libellé lu. */
    pastille?: number
    surPhoto?: boolean
}) {
    const lu = pastille && pastille > 0 ? `${libelle}, ${pastille} non lu${pastille > 1 ? 's' : ''}` : libelle
    return (
        <Pressable
            onPress={onPress}
            onLongPress={onLongPress}
            accessibilityRole="button"
            accessibilityLabel={lu}
            android_ripple={{ color: couleurs.presse, borderless: true, radius: cibles.min / 2 }}
            style={({ pressed }) => [styles.rond, surPhoto && styles.rondPhoto, pressed && styles.presse]}
        >
            <Picto name={picto} size={24} color={surPhoto ? couleurs.surEncre : couleur} strokeWidth={1.6} />
            {pastille && pastille > 0 ? <View style={styles.pastille}><Pastille valeur={pastille} /></View> : null}
        </Pressable>
    )
}

export function Avatar({ initiales, onPress, libelle = 'Compte' }: { initiales: string; onPress?: () => void; libelle?: string }) {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={libelle}
            style={({ pressed }) => [styles.avatar, pressed && styles.presse]}
        >
            <Text style={styles.avatarTexte} allowFontScaling={false}>{initiales.slice(0, 2).toUpperCase()}</Text>
        </Pressable>
    )
}

const styles = StyleSheet.create({
    plein: { alignSelf: 'stretch' },
    base: {
        minHeight: cibles.min,
        paddingHorizontal: espace.e6,
        paddingVertical: espace.e3,
        borderRadius: rayons.bouton,
        borderWidth: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: espace.e2,
        overflow: 'hidden',
    },
    texteSeul: { paddingHorizontal: espace.e3, alignSelf: 'center' },
    presse: { opacity: 0.86 },
    dessous: { color: couleurs.texte2, textAlign: 'center', marginTop: espace.e2 },
    rond: {
        width: cibles.min, height: cibles.min, borderRadius: cibles.min / 2,
        alignItems: 'center', justifyContent: 'center',
    },
    rondPhoto: { backgroundColor: 'rgba(255,255,255,0.20)' },
    pastille: { position: 'absolute', top: 6, right: 4 },
    avatar: {
        width: cibles.min, height: cibles.min, borderRadius: cibles.min / 2,
        backgroundColor: couleurs.avatarFond, alignItems: 'center', justifyContent: 'center',
    },
    avatarTexte: { fontFamily: polices.fort, fontSize: 16, color: couleurs.texte },
})
