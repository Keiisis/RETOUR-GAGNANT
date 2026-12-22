/* Aide (carte-g n° 58, ge-aide.html) : pile Compte, titre en ligne « Aide », recherche native,
   questions groupées par thème et dépliées sur place (chevron qui pivote, une seule ouverte à la
   fois). En bas : « Vous n'avez pas trouvé votre réponse ? » → Écrire à l'équipe, Prendre
   rendez-vous, puis les canaux de l'agence. Questions et réponses : textes du site (FAQ), tels
   quels ; toute modification se fait d'abord sur le site, puis ici. */
import React, { useMemo, useState } from 'react'
import { Linking, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { BoutonRond } from '../../components/g/Bouton'
import { Entete } from '../../components/g/Entete'
import { ListeDepliable } from '../../components/g/Depli'
import { EtatVide } from '../../components/g/Etats'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Picto } from '../../components/g/Picto'
import { useLang } from '../../contexts/LangContext'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { allerOnglet } from '../../navigation/aller'
import type { RootStackParamList } from '../../navigation/AppNavigator'

type Nav = NativeStackNavigationProp<RootStackParamList, 'FAQ'>

/* Source : frontend/app/(routes)/faq/page.tsx l.14-43 (apostrophes courbes). */
const FAQ = [
    {
        theme: 'Nationalité béninoise',
        items: [
            { q: 'Puis-je obtenir la nationalité béninoise en tant qu’afro-descendant ?', a: 'Oui. La loi n° 2024-31 reconnaît la nationalité béninoise aux Afro-descendants de 18 ans ou plus, sur demande en ligne auprès de la plateforme officielle My Afro Origins, qui applique ses propres frais. Notre accompagnement est gratuit : Retour Gagnant Bénin est une agence agréée. Nous constituons le dossier, assurons la liaison avec le Ministère de la Justice et le suivi jusqu’à la cérémonie officielle de remise.' },
            { q: 'Comment obtenir un passeport béninois ?', a: 'Le passeport est inclus dans la demande de nationalité et il est gratuit. L’État le remet directement lors de la cérémonie officielle de remise, au terme de la procédure : aucune démarche ni aucun frais séparés.' },
            { q: 'Quels sont vos délais de traitement ?', a: 'Les délais varient selon le service. Pour la nationalité, la plateforme officielle annonce 3 mois à compter de la réception du dossier complet. La création d’entreprise prend 1-2 semaines. Nous vous communiquons un délai précis lors de la consultation initiale.' },
        ],
    },
    {
        theme: 'Nos services',
        items: [
            { q: 'Combien coûte la création d’une entreprise au Bénin ?', a: 'La création d’une SARL commence à 150 000 FCFA, une SA à 250 000 FCFA. Un accompagnement complet est disponible sur devis selon la complexité de votre projet.' },
            { q: 'Comment fonctionne le suivi de chantier à distance ?', a: 'Nous assurons des visites régulières sur votre chantier avec des rapports WhatsApp hebdomadaires (photos et vidéos). Nous vérifions les factures, négocions les matériaux et coordonnons les intervenants.' },
            { q: 'Comment se déroule un accompagnement immobilier ?', a: 'Nous vérifions le Titre Foncier, réalisons une due diligence juridique, vous accompagnons chez le notaire et gérons les relations bailleurs-locataires. Chaque transaction est sécurisée juridiquement.' },
            { q: 'La première consultation est-elle gratuite ?', a: 'Oui, nous offrons un premier appel de 15 minutes gratuit pour évaluer votre projet et vous orienter vers les services adaptés. Réservez votre créneau via notre page Rendez-vous.' },
        ],
    },
    {
        theme: 'Application et assistance',
        items: [
            { q: 'Comment puis-je suivre l’avancement de mon dossier ?', a: 'Chaque client dispose d’un espace personnel sécurisé pour suivre l’état de son dossier en temps réel. Vous pouvez aussi accéder au suivi via notre page dédiée avec votre numéro de dossier et e-mail.' },
        ],
    },
]

const sansAccent = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export default function FAQScreen() {
    const navigation = useNavigation<Nav>()
    const { t } = useLang()
    const [recherche, setRecherche] = useState('')

    const themes = useMemo(() => {
        const q = sansAccent(recherche.trim())
        return FAQ.map(th => ({
            theme: th.theme,
            items: th.items.filter(i => !q || sansAccent(t(i.q)).includes(q) || sansAccent(t(i.a)).includes(q)),
        })).filter(th => th.items.length > 0)
    }, [recherche, t])

    return (
        <View style={styles.ecran}>
            <Entete mode="poussee" titre={t('Aide')} onRetour={navigation.goBack} />
            <ScrollView contentContainerStyle={{ paddingBottom: espace.e10 }} keyboardShouldPersistTaps="handled">
                <View style={styles.recherche}>
                    <Picto name="loupe" size={20} color={couleurs.texte2} />
                    <TextInput
                        value={recherche}
                        onChangeText={setRecherche}
                        placeholder={t('Rechercher une question')}
                        placeholderTextColor={couleurs.texte2}
                        accessibilityLabel={t('Rechercher une question')}
                        returnKeyType="search"
                        style={[texte.corps, styles.saisie]}
                    />
                    {recherche ? <BoutonRond picto="croix" libelle={t('Effacer la recherche')} onPress={() => setRecherche('')} /> : null}
                </View>

                {themes.length === 0 ? (
                    <EtatVide picto="loupe" titre={t('Aucun résultat')} phrase={t('Essayez avec d’autres mots-clés ou explorez les catégories.')} />
                ) : themes.map(th => (
                    <Section key={th.theme} titre={t(th.theme)}>
                        <ListeDepliable elements={th.items.map(it => ({ id: `${th.theme}-${it.q}`, titre: t(it.q), texte: t(it.a) }))} />
                    </Section>
                ))}

                <Section titre={t('Vous n’avez pas trouvé votre réponse ?')}>
                    <Groupe>
                        <Ligne titre={t('Écrire à l’équipe')} picto="bulle" onPress={() => allerOnglet(navigation, 'Messages')} />
                        <Ligne titre={t('Prendre rendez-vous')} picto="calendrier" onPress={() => navigation.navigate('Appointments', { openRequest: true })} />
                    </Groupe>
                </Section>
                <Section titre={t('Autres canaux')}>
                    <Groupe>
                        <Ligne titre={t('E-mail')} sous="contact@retourgagnantbenin.bj" picto="document" onPress={() => { Linking.openURL('mailto:contact@retourgagnantbenin.bj').catch(() => {}) }} />
                        <Ligne titre="WhatsApp" sous="+229 01 94 35 50 50" picto="bulle" onPress={() => { Linking.openURL('https://wa.me/2290194355050').catch(() => {}) }} />
                        <Ligne titre={t('Téléphone')} sous="+229 01 94 35 50 50" picto="telephone" onPress={() => { Linking.openURL('tel:+2290194355050').catch(() => {}) }} />
                    </Groupe>
                </Section>
            </ScrollView>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    recherche: {
        flexDirection: 'row', alignItems: 'center', gap: espace.e2, minHeight: 56, marginHorizontal: espace.marge, marginTop: espace.e2,
        backgroundColor: couleurs.surface, borderRadius: rayons.pilule, paddingLeft: espace.e4, paddingRight: espace.e1,
    },
    saisie: { flex: 1, color: couleurs.texte, paddingVertical: espace.e2 },
})
