/* Jalons verticaux (gabarits-ecrans GE8 : suivi de commande, prochaines étapes d'une
   proposition). Forme + mot, jamais la couleur seule : coche pleine = fait, anneau
   vert = en cours, anneau gris = à venir. Une ligne continue relie les pastilles. */
import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { couleurs, espace, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { Picto } from './Picto'

export type EtatJalon = 'fait' | 'encours' | 'avenir'
export interface Jalon { titre: string; detail?: string; etat: EtatJalon }

const MOT: Record<EtatJalon, string> = { fait: 'fait', encours: 'en cours', avenir: 'à venir' }

export function Jalons({ jalons }: { jalons: Jalon[] }) {
    const { t } = useLang()
    return (
        <View style={styles.bloc}>
            {jalons.map((j, i) => (
                <View key={`${j.titre}-${i}`} style={styles.rang} accessible accessibilityLabel={`${j.titre}, ${t(MOT[j.etat])}${j.detail ? `, ${j.detail}` : ''}`}>
                    <View style={styles.rail}>
                        <View style={[styles.point, j.etat === 'fait' && styles.fait, j.etat === 'encours' && styles.encours]}>
                            {j.etat === 'fait' ? <Picto name="coche" size={12} color={couleurs.surAction} strokeWidth={2.6} /> : null}
                        </View>
                        {i < jalons.length - 1 ? <View style={[styles.trait, j.etat === 'fait' && styles.traitFait]} /> : null}
                    </View>
                    <View style={styles.textes}>
                        <Text style={[texte.corpsFort, { color: j.etat === 'avenir' ? couleurs.texte2 : couleurs.texte }]}>{j.titre}</Text>
                        {j.detail ? <Text style={[texte.sous, styles.gris]}>{j.detail}</Text> : null}
                    </View>
                </View>
            ))}
        </View>
    )
}

const styles = StyleSheet.create({
    bloc: { backgroundColor: couleurs.surface, borderRadius: 24, paddingHorizontal: espace.e4, paddingVertical: espace.e4 },
    rang: { flexDirection: 'row', gap: espace.e3 },
    rail: { width: 20, alignItems: 'center' },
    point: {
        width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: couleurs.texte3,
        alignItems: 'center', justifyContent: 'center', backgroundColor: couleurs.surface,
    },
    fait: { backgroundColor: couleurs.action, borderColor: couleurs.action },
    encours: { borderColor: couleurs.action, borderWidth: 5 },
    trait: { flex: 1, width: 2, minHeight: 20, backgroundColor: couleurs.filet },
    traitFait: { backgroundColor: couleurs.action },
    textes: { flex: 1, paddingBottom: espace.e4, gap: 2 },
    gris: { color: couleurs.texte2 },
})
