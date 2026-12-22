/* Proposition de recherche ancestrale, juste après l'envoi du dossier de nationalité
   (g-services\gs-proposition-ancestrale.html). Deux réponses au pouce : « Accepter et
   recevoir le devis » (vert) ou « Non merci, peut-être plus tard » (neutre, ferme).
   DÉCISION DE KEVIN : plus de paiement ici ni de « Payer et lancer ». Le devis arrive
   dans Compte, Factures et devis, où il se signe puis se paie (feuille unique).
   Forfait : source UNIQUE useServiceBase('recherche-ancestrale'), comme la fiche du service ;
   sans lui, « Prix indisponible ». Aucun montant dans le code. */

import React, { useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Bouton } from '../../components/g/Bouton'
import { Entete } from '../../components/g/Entete'
import { FeuilleDevis } from '../../components/g/FeuilleRdvService'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { couleurs, espace, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { allerOnglet } from '../../navigation/aller'
import { prixAffiche, useServiceBase } from '../../lib/prix-services'

/* Étapes reprises mot pour mot du site : frontend/lib/content/rechercheAncestrale.ts l.26-28. */
const INCLUS = [
    { titre: 'Collecte des pièces', desc: 'Nous réunissons les actes disponibles de votre lignée (parents, grands-parents, aïeux).' },
    { titre: 'Recherche en archives', desc: 'Consultation des archives officielles et des bases de données diasporiques.' },
    { titre: 'Reconstitution', desc: 'Avec nos associations partenaires, nous reconstituons le fil de votre lignée.' },
]

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function AncestralProposalScreen({ navigation, route }: { navigation: any; route?: any }) {
    const { t } = useLang()
    const insets = useSafeAreaInsets()
    const [rdv, setRdv] = useState(false)

    const manquantes: string[] = Array.isArray(route?.params?.missing) ? route.params.missing : []
    const base = useServiceBase('recherche-ancestrale')
    const forfait = prixAffiche(base.service)

    const fermer = () => allerOnglet(navigation, 'Home')

    return (
        <View style={styles.ecran}>
            <Entete titre={t('Proposition')} mode="plein" onRetour={fermer} />
            <ScrollView contentContainerStyle={{ paddingBottom: 180 + insets.bottom }}>
                <View style={styles.tete}>
                    <Text style={[texte.sous, styles.gris]}>{t('Dossier de nationalité déposé')}</Text>
                    <Text style={[texte.titreFort, styles.encre]} accessibilityRole="header">{t('Complétez votre lignée')}</Text>
                    <Text style={[texte.corps, styles.gris]}>
                        {manquantes.length
                            ? t('Votre demande est déposée. Il manque des pièces sur vos ancêtres : nous pouvons les retrouver pour vous.')
                            : t('Votre demande est déposée. Nous pouvons aussi retrouver pour vous les actes de vos aïeux.')}
                    </Text>
                </View>

                {manquantes.length ? (
                    <Section titre={t('Pièces manquantes')}>
                        <Groupe>{manquantes.map(m => <Ligne key={m} type="valeur" titre={t(m)} />)}</Groupe>
                    </Section>
                ) : null}

                <Section titre={t('Nous retrouvons vos racines')} pied={t('Notre équipe échangera avec vous par messagerie pour affiner la recherche.')}>
                    <Groupe>
                        {INCLUS.map(i => <Ligne key={i.titre} type="valeur" titre={t(i.titre)} sous={t(i.desc)} />)}
                    </Groupe>
                </Section>

                {base.etat !== 'lecture' ? (
                    <Section>
                        <Groupe><Ligne type="valeur" titre={t('Forfait recherche ancestrale')} valeur={forfait ?? t('Prix indisponible')} /></Groupe>
                    </Section>
                ) : null}
            </ScrollView>

            <View style={[styles.pied, { paddingBottom: insets.bottom + espace.e3 }]}>
                <Bouton libelle={t('Accepter et recevoir le devis')} onPress={() => setRdv(true)} plein />
                <Bouton libelle={t('Non merci, peut-être plus tard')} variante="neutre" onPress={fermer} plein />
                <Text style={[texte.note, styles.gris, styles.note]}>{t('Vous pourrez demander ce devis à tout moment depuis la recherche de services.')}</Text>
            </View>

            <FeuilleDevis visible={rdv} onFermer={() => setRdv(false)} service="Recherche Ancestrale" libelle={t('Recherche ancestrale')} forfait={forfait} />
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    tete: { paddingHorizontal: espace.gouttiere, gap: espace.e2, paddingTop: espace.e2 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    pied: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: couleurs.surface, paddingHorizontal: espace.marge, paddingTop: espace.e3, gap: espace.e2, borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: couleurs.filet },
    note: { textAlign: 'center' },
})
