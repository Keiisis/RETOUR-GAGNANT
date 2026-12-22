/* Listes groupées du canon G (g.css .groupe/.ligne ; Android .and-liste/.and-item).
   · Section : titre + groupe + note de bas.
   · Groupe : surface blanche arrondie, filets en retrait entre les lignes.
   · Ligne : la ligne ENTIÈRE est la cible (un seul élément lu).
       lien         → chevron (Android : aucun, la ligne suffit ; iOS : chevron) ;
       valeur       → valeur à droite, ligne statique ;
       interrupteur → rôle switch porté par toute la ligne (rien d'activé d'office) ;
       radio        → rôle radio, rond M3 à gauche (rien de coché d'office). */

import React from 'react'
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { cibles, couleurs, espace, estIOS, rayons, texte } from '../../config/theme'
import { Picto, type NomPicto } from './Picto'

export function Section({ titre, pied, children, style }: {
    titre?: string; pied?: string; children: React.ReactNode; style?: StyleProp<ViewStyle>
}) {
    return (
        <View style={[styles.section, style]}>
            {titre ? <Text style={[texte.titreSection, styles.sectionTitre]} accessibilityRole="header">{titre}</Text> : null}
            {children}
            {pied ? <Text style={[texte.note, styles.sectionPied]}>{pied}</Text> : null}
        </View>
    )
}

export function Groupe({ children, role, libelle, style }: {
    children: React.ReactNode
    /** radiogroup pour une liste de radios. */
    role?: 'radiogroup'
    libelle?: string
    style?: StyleProp<ViewStyle>
}) {
    const lignes = React.Children.toArray(children).filter(Boolean)
    return (
        <View style={[styles.groupe, style]} accessibilityRole={role} accessibilityLabel={libelle}>
            {lignes.map((l, i) => (
                <React.Fragment key={i}>
                    {i > 0 ? <View style={styles.filet} /> : null}
                    {l}
                </React.Fragment>
            ))}
        </View>
    )
}

export interface LigneProps {
    titre: string
    sous?: string
    valeur?: string
    /** Picto au trait, sans carré teinté. */
    picto?: NomPicto
    /** Contenu libre à droite (Statut, Bouton petit). */
    droite?: React.ReactNode
    type?: 'lien' | 'valeur' | 'interrupteur' | 'radio'
    coche?: boolean
    onPress?: () => void
    mono?: boolean
    desactive?: boolean
    /** Action destructive (supprimer, annuler) : titre et picto en rouge texte. */
    danger?: boolean
    accessibilityLabel?: string
}

export function Ligne({
    titre, sous, valeur, picto, droite, type = 'lien', coche = false, onPress, mono, desactive, danger, accessibilityLabel,
}: LigneProps) {
    const interactive = type !== 'valeur' && !!onPress
    const role = type === 'interrupteur' ? 'switch' : type === 'radio' ? 'radio' : interactive ? 'button' : undefined
    const etat = type === 'interrupteur' || type === 'radio'
        ? { checked: coche, disabled: !!desactive }
        : { disabled: !!desactive }
    const hauteur = type === 'interrupteur' ? cibles.ligneInterrupteur : sous ? cibles.ligneDouble : cibles.ligne

    const contenu = (
        <>
            {type === 'radio' ? <Radio coche={coche} /> : null}
            {picto ? <Picto name={picto} size={22} color={danger ? couleurs.erreurTexte : couleurs.texte2} /> : null}
            <View style={styles.texte}>
                <Text style={[texte.corpsFort, danger ? styles.danger : styles.encre]}>{titre}</Text>
                {sous ? <Text style={[texte.sous, styles.gris]}>{sous}</Text> : null}
            </View>
            {valeur ? <Text style={[mono ? texte.mono : texte.corps, styles.gris, styles.valeur]}>{valeur}</Text> : null}
            {droite}
            {type === 'interrupteur' ? <Interrupteur actif={coche} /> : null}
            {type === 'lien' && interactive && estIOS ? <Picto name="chevron-d" size={16} color={couleurs.texte3} /> : null}
        </>
    )

    if (!interactive) {
        return (
            <View style={[styles.ligne, { minHeight: hauteur }]} accessible accessibilityLabel={accessibilityLabel}>
                {contenu}
            </View>
        )
    }
    return (
        <Pressable
            onPress={desactive ? undefined : onPress}
            accessibilityRole={role}
            accessibilityState={etat}
            accessibilityLabel={accessibilityLabel}
            android_ripple={{ color: couleurs.presse }}
            style={({ pressed }) => [styles.ligne, { minHeight: hauteur }, pressed && estIOS && styles.presse, desactive && styles.desactive]}
        >
            {contenu}
        </Pressable>
    )
}

/** Rond radio M3 (20 dp) ; la cible est la ligne. */
export function Radio({ coche }: { coche: boolean }) {
    return (
        <View style={[styles.radio, coche && styles.radioCoche]} importantForAccessibility="no-hide-descendants">
            {coche ? <View style={styles.radioPoint} /> : null}
        </View>
    )
}

/** Interrupteur M3 52 × 32 (piste claire cerclée quand éteint). Visuel seul. */
export function Interrupteur({ actif }: { actif: boolean }) {
    return (
        <View style={[styles.piste, actif ? styles.pisteActive : styles.pisteEteinte]} importantForAccessibility="no-hide-descendants">
            <View style={[styles.pouce, actif ? styles.pouceActif : styles.pouceEteint]}>
                {actif ? <Picto name="coche" size={14} color={couleurs.action} strokeWidth={2.4} /> : null}
            </View>
        </View>
    )
}

const styles = StyleSheet.create({
    section: { marginHorizontal: espace.marge, marginTop: espace.e5 },
    sectionTitre: { color: couleurs.texte, paddingHorizontal: espace.e1, marginBottom: espace.e2 },
    sectionPied: { color: couleurs.texte2, paddingHorizontal: espace.e1, marginTop: espace.e2 },
    groupe: { backgroundColor: couleurs.surface, borderRadius: rayons.groupe, overflow: 'hidden' },
    filet: { height: StyleSheet.hairlineWidth * 2, backgroundColor: couleurs.filet, marginLeft: espace.e4 },
    ligne: {
        flexDirection: 'row', alignItems: 'center', gap: espace.e4,
        paddingHorizontal: espace.e4, paddingVertical: espace.e2,
    },
    presse: { backgroundColor: couleurs.presse },
    desactive: { opacity: 0.5 },
    texte: { flex: 1, minWidth: 0 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    danger: { color: couleurs.erreurTexte },
    /* Une valeur longue passe à la ligne au lieu d'écraser le libellé (« For / mat / s »). */
    valeur: { textAlign: 'right', flexShrink: 1, maxWidth: '60%' },
    radio: {
        width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: couleurs.contour,
        alignItems: 'center', justifyContent: 'center',
    },
    radioCoche: { borderColor: couleurs.action },
    radioPoint: { width: 10, height: 10, borderRadius: 5, backgroundColor: couleurs.action },
    piste: { width: 52, height: 32, borderRadius: 16, justifyContent: 'center' },
    pisteActive: { backgroundColor: couleurs.action },
    pisteEteinte: { backgroundColor: couleurs.filet, borderWidth: 2, borderColor: couleurs.contour },
    pouce: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
    pouceActif: { width: 24, height: 24, backgroundColor: couleurs.surface, marginLeft: 24 },
    pouceEteint: { width: 16, height: 16, backgroundColor: couleurs.contour, marginLeft: 6 },
})
