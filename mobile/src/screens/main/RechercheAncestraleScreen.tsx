/* Recherche ancestrale (g-services\gs-recherche-ancestrale.html).
   DÉCISION DE KEVIN (17/12/2026) : UN SEUL parcours. On demande un devis ; il arrive
   dans Compte, Factures et devis ; on le signe puis on le paie dans la feuille
   unique Signer, Payer (déjà codée : écran Invoices, paramètre `ouvrir`).
   Plus de « Payer et lancer », aucun paiement direct, aucun montant ici : le
   montant est celui du devis, lu à /api/mobile/invoices.
   Plan familial : « Commence après la signature du devis » tant que le devis
   n'est ni signé ni payé. */

import React, { useCallback, useState } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import { FicheService, Etapes, ListeSimple, Paragraphe, Questions } from '../../components/g/FicheService'
import { FeuilleDevis } from '../../components/g/FeuilleRdvService'
import { Segmente } from '../../components/g/Segmente'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Statut, type EtatStatut } from '../../components/g/Badge'
import { View } from 'react-native'
import { espace } from '../../config/theme'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { cleDocuments, estADevisSigner, estDevisRA, lireDocumentsServeur, type Invoice } from '../../lib/documents-liste'
import { formaterFcfa } from '../../lib/montant'
import { avecMemoire, etatMemorise } from '../../lib/memoire'
import { dateLongue } from '../../lib/dates'
import { prixAffiche, useServiceBase } from '../../lib/prix-services'

type Partie = 'apercu' | 'etapes' | 'questions'

/* Textes de la page web (frontend/lib/content/rechercheAncestrale.ts). */
const COMPRIS = [
    "Consultation d’archives officielles",
    'Accès à des bases de données spécialisées',
    'Partenariats avec des associations expertes',
    'Un accompagnement méthodique et respectueux',
]
const PIECES = [
    'Extrait de naissance de vos deux parents (père et mère)',
    'Extrait de naissance ou de décès de vos grands-parents (côté paternel et maternel)',
    'Actes de mariage, notariés, militaires ou de décès des arrière-grands-parents',
]
const ETAPES = [
    { titre: 'Collecte des pièces', desc: 'Nous réunissons les actes disponibles de votre lignée (parents, grands-parents, aïeux).' },
    { titre: 'Recherche en archives', desc: 'Consultation des archives officielles et des bases de données diasporiques.' },
    { titre: 'Reconstitution', desc: 'Avec nos associations partenaires, nous reconstituons le fil de votre lignée.' },
]
const FAQ = [
    { q: 'Quelles pièces dois-je fournir pour commencer ?', r: 'Les actes disponibles de votre lignée (parents, grands-parents, arrière-grands-parents). Nous vous indiquons les alternatives pour ce qui manque.' },
    { q: 'Comment se déroule la recherche ?', r: 'Nous combinons archives officielles, bases de données diasporiques et associations partenaires pour reconstituer votre lignée.' },
    { q: 'Que se passe-t-il si des documents manquent ?', r: "C’est fréquent sur plusieurs générations. Nous explorons les sources alternatives et vous accompagnons pour reconstituer les pièces." },
]


// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function RechercheAncestraleScreen({ navigation }: { navigation: any }) {
    const { t } = useLang()
    const { profile } = useAuth()
    const cle = cleDocuments(profile?.id)
    const [docs, setDocs] = useState<Invoice[]>(() => etatMemorise<Invoice[]>(cle, []))
    const [partie, setPartie] = useState<Partie>('apercu')
    const [rdv, setRdv] = useState(false)
    const base = useServiceBase('recherche-ancestrale')

    useFocusEffect(useCallback(() => {
        void avecMemoire<Invoice[]>(cle, lireDocumentsServeur, (liste) => setDocs(liste), { fraicheurMs: 0 })
    }, [cle]))

    const devis = docs.find(estDevisRA) ?? null
    const aSigner = !!devis && estADevisSigner(devis)
    const regle = !!devis && devis.status === 'paid'
    const etatDevis: { etat: EtatStatut; libelle: string } | null = !devis ? null
        : regle ? { etat: 'fait', libelle: t('Réglé') }
            : aSigner ? { etat: 'attente', libelle: t('À signer') }
                : { etat: 'attente', libelle: t('À payer') }
    const recu = devis ? dateLongue(new Date(devis.issued_at), { day: 'numeric', month: 'long' }) : ''
    const montant = devis && typeof devis.amount === 'number' ? (devis.currency === 'XOF' ? formaterFcfa(devis.amount) : `${devis.amount} ${devis.currency}`) : null

    const ouvrirDevis = () => devis && navigation.navigate('Invoices', { ouvrir: devis.id })

    return (
        <>
            <FicheService
                titre={t('Recherche ancestrale')}
                sousTitre={t('Retrouvez la trace de ceux que l’histoire a effacés')}
                photo={require('../../../assets/services/registre.webp')}
                navigation={navigation}
                partage="Retrouvez vos ancêtres béninois avec Retour Gagnant : https://www.retourgagnantbenin.bj/services/recherche-ancestrale"
                resume={devis ? { libelle: regle ? t('Votre devis') : aSigner ? t('Votre devis, à signer') : t('Votre devis, à payer'), valeur: montant ?? t('Prix indisponible') } : undefined}
                action={devis && !regle
                    ? { libelle: aSigner ? t('Voir mon devis') : t('Payer mon devis'), onPress: ouvrirDevis }
                    : !devis ? { libelle: t('Demander mon devis'), onPress: () => setRdv(true) } : undefined}
            >
                <View style={{ marginTop: espace.e4, marginHorizontal: espace.marge }}>
                    <Segmente<Partie>
                        libelle={t('Parties de la fiche')}
                        valeur={partie}
                        onChange={setPartie}
                        segments={[
                            { cle: 'apercu', libelle: t('Aperçu') },
                            { cle: 'etapes', libelle: t('Étapes') },
                            { cle: 'questions', libelle: t('Questions') },
                        ]}
                    />
                </View>

                {partie === 'apercu' ? (
                    <>
                        <Section titre={t('Votre recherche')}>
                            <Groupe>
                                {devis && etatDevis ? (
                                    <Ligne
                                        titre={t('Votre devis')}
                                        sous={`${devis.invoice_ref}, ${t('reçu le')} ${recu}`}
                                        droite={<Statut etat={etatDevis.etat} libelle={etatDevis.libelle} />}
                                        onPress={ouvrirDevis}
                                    />
                                ) : <Ligne type="valeur" titre={t('Votre devis')} sous={t('Pas encore demandé')} />}
                                <Ligne
                                    titre={t('Arbre généalogique')}
                                    sous={regle ? t('Votre lignée, génération après génération') : t('Commence après la signature du devis')}
                                    picto="arbre"
                                    onPress={() => navigation.navigate('Genealogie')}
                                />
                            </Groupe>
                        </Section>
                        <Paragraphe>{t("Pour des millions de descendants de la diaspora africaine, une partie de la lignée a été effacée par la traite transatlantique. Nous mobilisons archives, bases de données spécialisées et associations expertes pour reconstituer votre lignée africaine.")}</Paragraphe>
                        <ListeSimple titre={t('Ce qui est compris')} items={COMPRIS.map(c => t(c))} />
                        <ListeSimple
                            titre={t('Pièces à réunir')}
                            items={PIECES.map(p => t(p))}
                            pied={t("L’ensemble des pièces sont à transmettre par voie électronique : une démarche simple et sécurisée pour débuter votre recherche.")}
                        />
                    </>
                ) : partie === 'etapes' ? (
                    <Etapes titre={t('Comment ça se passe')} etapes={ETAPES.map(e => ({ titre: t(e.titre), desc: t(e.desc) }))} />
                ) : (
                    <Questions titre={t('Questions fréquentes')} items={FAQ.map(f => ({ q: t(f.q), r: t(f.r) }))} />
                )}
            </FicheService>

            <FeuilleDevis visible={rdv} onFermer={() => setRdv(false)} service="Recherche Ancestrale" libelle={t('Recherche ancestrale')} forfait={prixAffiche(base.service)} />
        </>
    )
}
