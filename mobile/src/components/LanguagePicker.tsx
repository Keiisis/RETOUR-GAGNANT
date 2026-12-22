/* Langue de l'application (Compte) : dialogue plein écran M3, croix + titre, recherche, lignes
   radio (la langue courante cochée : c'est l'état, pas un choix imposé). Le choix s'applique au
   toucher (traduction en direct), puis la page se ferme. */
import React, { useMemo, useState } from 'react'
import { Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useLang, SUPPORTED_LANGUAGES, type LangCode } from '../contexts/LangContext'
import { couleurs, espace, rayons, texte } from '../config/theme'
import { Entete } from './g/Entete'
import { Groupe, Ligne, Section } from './g/Liste'
import { Picto } from './g/Picto'

export default function LanguagePicker({ visible, onClose }: { visible: boolean; onClose: () => void }) {
    const { lang, setLang, t } = useLang()
    const insets = useSafeAreaInsets()
    const [recherche, setRecherche] = useState('')
    const langues = useMemo(() => {
        const q = recherche.trim().toLowerCase()
        return q ? SUPPORTED_LANGUAGES.filter(l => l.nativeLabel.toLowerCase().includes(q) || l.label.toLowerCase().includes(q)) : SUPPORTED_LANGUAGES
    }, [recherche])
    const choisir = (code: LangCode) => { setLang(code); setTimeout(onClose, 140) }

    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
            <View style={styles.ecran}>
                <Entete mode="plein" titre={t('Langue de l’application')} onRetour={onClose} />
                <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + espace.e6 }} keyboardShouldPersistTaps="handled">
                    <Text style={[texte.sous, styles.intro]}>{t('La traduction s’applique tout de suite.')}</Text>
                    <View style={styles.recherche}>
                        <Picto name="loupe" size={20} color={couleurs.texte2} />
                        <TextInput
                            value={recherche}
                            onChangeText={setRecherche}
                            placeholder={t('Rechercher une langue')}
                            placeholderTextColor={couleurs.texte2}
                            accessibilityLabel={t('Rechercher une langue')}
                            style={[texte.corps, styles.saisie]}
                        />
                    </View>
                    <Section titre={t('Langues disponibles')}>
                        <Groupe role="radiogroup" libelle={t('Langues disponibles')}>
                            {langues.map(l => (
                                <Ligne key={l.code} type="radio" titre={l.nativeLabel} sous={l.label} coche={l.code === lang} onPress={() => choisir(l.code)} />
                            ))}
                        </Groupe>
                    </Section>
                </ScrollView>
            </View>
        </Modal>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    intro: { color: couleurs.texte2, marginHorizontal: espace.marge + 4 },
    recherche: {
        flexDirection: 'row', alignItems: 'center', gap: espace.e2, minHeight: 56, marginHorizontal: espace.marge, marginTop: espace.e3,
        backgroundColor: couleurs.surface, borderRadius: rayons.pilule, paddingHorizontal: espace.e4,
    },
    saisie: { flex: 1, color: couleurs.texte, paddingVertical: espace.e2 },
})
