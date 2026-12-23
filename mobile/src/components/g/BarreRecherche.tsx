/* Barre de recherche M3 (pilule, loupe, croix pour effacer) : Services, Aide, Langue. */
import React from 'react'
import { StyleSheet, TextInput, View } from 'react-native'
import { useLang } from '../../contexts/LangContext'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { BoutonRond } from './Bouton'
import { Picto } from './Picto'

/** Comparaison de recherche : « etat » trouve « État ». */
export const sansAccent = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

export function BarreRecherche({ libelle, valeur, onChange }: { libelle: string; valeur: string; onChange: (v: string) => void }) {
    const { t } = useLang()
    return (
        <View style={styles.barre}>
            <Picto name="loupe" size={20} color={couleurs.texte2} />
            <TextInput
                value={valeur}
                onChangeText={onChange}
                placeholder={libelle}
                placeholderTextColor={couleurs.texte2}
                accessibilityLabel={libelle}
                returnKeyType="search"
                autoCorrect={false}
                style={[texte.corps, styles.saisie]}
            />
            {valeur ? <BoutonRond picto="croix" libelle={t('Effacer la recherche')} onPress={() => onChange('')} /> : null}
        </View>
    )
}

const styles = StyleSheet.create({
    barre: {
        flexDirection: 'row', alignItems: 'center', gap: espace.e2, minHeight: 56, marginHorizontal: espace.marge, marginTop: espace.e2,
        backgroundColor: couleurs.surface, borderRadius: rayons.pilule, paddingLeft: espace.e4, paddingRight: espace.e1,
    },
    saisie: { flex: 1, minHeight: 48, color: couleurs.texte, paddingVertical: espace.e2 },
})
