/* Paiement en vérification ou bloqué : remplace le bouton « Payer » de la cible.
   Titre + phrase + référence (mono) + « Actualiser » qui relit le serveur. Aucun nouveau paiement.
   Paiement reçu à régulariser, ou resté sans réponse 30 min : « Écrire à l'équipe » (onglet Messages).
   `enCours` : vérification juste après le widget, indicateur déjà en marche. */
import React, { useContext, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { NavigationContext } from '@react-navigation/native'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { textesPaiementSuivi, type PaiementSuivi } from '../../lib/paiement-suivi'
import { allerOnglet } from '../../navigation/aller'
import { Bouton } from './Bouton'
import { Picto } from './Picto'

export function BlocPaiementSuivi({ suivi, onActualiser, enCours = false }: { suivi: PaiementSuivi; onActualiser?: () => Promise<unknown>; enCours?: boolean }) {
    const { t } = useLang()
    /* Facultatif : la galerie de développement rend ce bloc hors navigateur. */
    const navigation = useContext(NavigationContext)
    const [lecture, setLecture] = useState(false)
    const { titre, phrase, contacter } = textesPaiementSuivi(suivi)
    const reference = suivi.transaction_id || suivi.order_id
    return (
        <View style={styles.bloc} accessibilityLiveRegion="polite">
            <View style={styles.tete} accessible accessibilityLabel={`${t(titre)}. ${t(phrase)}${reference ? ` ${t('Référence')} : ${reference}` : ''}`}>
                <View style={styles.rond}><Picto name="horloge" size={20} color={couleurs.surAttente} /></View>
                <View style={styles.textes}>
                    <Text style={[texte.titre, styles.encre]}>{t(titre)}</Text>
                    <Text style={[texte.sous, styles.gris]}>{t(phrase)}</Text>
                    {reference ? (
                        <Text style={[texte.sous, styles.gris]}>
                            {t('Référence')} : <Text style={[texte.mono, styles.encre]}>{reference}</Text>
                        </Text>
                    ) : null}
                </View>
            </View>
            {onActualiser ? (
                <Bouton
                    libelle={t('Actualiser')}
                    variante="tonal"
                    picto="rafraichir"
                    chargement={lecture || enCours}
                    onPress={() => { setLecture(true); void onActualiser().finally(() => setLecture(false)) }}
                    plein
                />
            ) : null}
            {contacter && navigation ? (
                <Bouton libelle={t('Écrire à l’équipe')} variante="texte" picto="bulle" onPress={() => allerOnglet(navigation, 'Messages')} plein />
            ) : null}
        </View>
    )
}

const styles = StyleSheet.create({
    bloc: { backgroundColor: couleurs.surfaceVariante, borderRadius: rayons.tuile, padding: espace.e4, gap: espace.e3 },
    tete: { flexDirection: 'row', gap: espace.e3, alignItems: 'flex-start' },
    rond: { width: 36, height: 36, borderRadius: 18, backgroundColor: couleurs.attente, alignItems: 'center', justifyContent: 'center' },
    textes: { flex: 1, gap: espace.e1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
})
