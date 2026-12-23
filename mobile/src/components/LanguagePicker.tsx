/* Langue de l'application (Compte) : dialogue plein écran M3, croix + titre, recherche, lignes
   radio (la langue courante cochée : c'est l'état, pas un choix imposé). Le choix s'applique au
   toucher (traduction en direct), puis la page se ferme. */
import React, { useMemo, useState } from 'react'
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useLang, SUPPORTED_LANGUAGES, type LangCode } from '../contexts/LangContext'
import { couleurs, espace, texte } from '../config/theme'
import { BarreRecherche, sansAccent } from './g/BarreRecherche'
import { Entete } from './g/Entete'
import { Groupe, Ligne, Section } from './g/Liste'

export default function LanguagePicker({ visible, onClose }: { visible: boolean; onClose: () => void }) {
    const { lang, setLang, t } = useLang()
    const insets = useSafeAreaInsets()
    const [recherche, setRecherche] = useState('')
    const langues = useMemo(() => {
        const q = sansAccent(recherche)
        return q ? SUPPORTED_LANGUAGES.filter(l => sansAccent(`${l.nativeLabel} ${l.label}`).includes(q)) : SUPPORTED_LANGUAGES
    }, [recherche])
    const choisir = (code: LangCode) => { setLang(code); setTimeout(onClose, 140) }

    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
            <View style={styles.ecran}>
                <Entete mode="plein" titre={t('Langue de l’application')} onRetour={onClose} />
                <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + espace.e6 }} keyboardShouldPersistTaps="handled">
                    <Text style={[texte.sous, styles.intro]}>{t('La traduction s’applique tout de suite.')}</Text>
                    <BarreRecherche libelle={t('Rechercher une langue')} valeur={recherche} onChange={setRecherche} />
                    <Section titre={t('Langues disponibles')}>
                        <Groupe role="radiogroup" libelle={t('Langues disponibles')}>
                            {langues.map(l => (
                                <Ligne key={l.code} type="radio" titre={l.nativeLabel} sous={l.label === l.nativeLabel ? undefined : l.label} coche={l.code === lang} onPress={() => choisir(l.code)} />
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
})
