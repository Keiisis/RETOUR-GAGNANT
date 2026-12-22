/* Nationalité béninoise : présentation du service phare (g-services\gs-nationalite.html).
   Couverture photo + trois parties (Aperçu, Pièces, Questions). Aucun paiement :
   accompagnement gratuit, la demande se dépose dans le formulaire.
   Texte : page_sections (page='nationalite-vip', section_key='page_content'),
   comme le site ; le repli ci-dessous ne contient AUCUN montant (les frais de la
   plateforme officielle viennent du texte saisi en base). */

import React, { useEffect, useState } from 'react'
import { View } from 'react-native'
import { Faits, Etapes, FicheService, ListeSimple, Paragraphe, Questions } from '../../components/g/FicheService'
import { FeuilleRdvService } from '../../components/g/FeuilleRdvService'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Segmente } from '../../components/g/Segmente'
import { espace } from '../../config/theme'
import { supabase } from '../../config/supabase'
import { useLang } from '../../contexts/LangContext'
import { dateLongue } from '../../lib/dates'
import { useDossierNationalite } from '../../lib/dossier-nationalite'
import { avecMemoire, etatMemorise } from '../../lib/memoire'
import { MOT_ETAPE, statutAffiche } from '../../lib/statuts'
import { allerOnglet } from '../../navigation/aller'

type Partie = 'apercu' | 'pieces' | 'questions'

const DEFAULT_NATIONALITE_VIP = {
    hero_subtitle: "Procédure personnalisée et accompagnée de A à Z par une agence agréée ; notre accompagnement est gratuit. Votre passeport béninois est inclus : l’État vous le remet lors de la cérémonie officielle.",
    etapes: [
        { num: '01', title: 'Constitution du dossier', desc: 'Nous réunissons et fiabilisons chaque pièce : la vôtre et celle de votre lignée.' },
        { num: '02', title: 'Suivi personnalisé', desc: 'Un conseiller dédié vous accompagne, étape par étape, en toute transparence.' },
        { num: '03', title: 'Cérémonie officielle de remise', desc: "L’État vous remet vos documents officiels, passeport compris, lors de la cérémonie." },
    ],
    documents_intro: 'Nous vous guidons pièce par pièce : y compris pour les actes de vos parents, grands-parents et arrière-grands-parents.',
    documents: [
        "Preuve d’afro-descendance", 'Preuve de profession', 'Justificatif de domicile', "Pièce d’identité en cours de validité",
        'Votre extrait de naissance', 'Casier judiciaire', 'Extrait de naissance de vos deux parents (père et mère)',
        'Copie du livret de famille de vos parents',
        'Extrait de naissance de vos arrière-grands-parents (du côté du père et du côté de la mère)',
        'Copie de votre livret de famille si enfant mineur',
        'Et tout autre document (acte de mariage ; notariale ; acte militaire ; de décès) de vos grands-parents et arrière-grands-parents.',
    ],
    documents_note: 'Cette liste peut varier selon votre situation individuelle. Nos conseillers vous transmettront la liste définitive lors de votre consultation.',
    elig_intro: "Deux questions pour une première orientation. Aucune donnée n’est enregistrée : c’est indicatif.",
    elig_q1: 'Êtes-vous afro-descendant(e) de la diaspora ?',
    elig_q2: 'Pouvez-vous documenter un lien avec le Bénin (ascendance, actes) ?',
    faq: [
        { q: 'Qui peut demander la nationalité par afro-descendance ?', r: 'Toute personne de la diaspora afro-descendante en mesure d’établir un lien avec le Bénin. Nos conseillers évaluent précisément votre situation lors du premier échange, sans engagement.' },
        { q: 'Dois-je résider au Bénin pour lancer la démarche ?', r: 'Non. Nous accompagnons la diaspora à distance : la constitution du dossier et le suivi se font sans que vous ayez à vous déplacer.' },
        { q: 'Et si des documents de mes parents ou grands-parents manquent ?', r: 'C’est fréquent sur plusieurs générations. Nous vous indiquons les pièces alternatives acceptées et vous aidons à reconstituer ce qui manque.' },
        { q: 'Combien de temps prend la procédure ?', r: 'La plateforme officielle annonce 3 mois à compter de la réception du dossier complet. Nous vous aidons à le réunir avant le dépôt.' },
        { q: 'Combien coûte l’accompagnement ?', r: 'Notre accompagnement est gratuit. La plateforme officielle My Afro Origins affiche ses propres frais, payés en ligne.' },
        { q: 'Et le passeport ?', r: 'Il est inclus dans la demande de nationalité et gratuit : l’État vous le remet lors de la cérémonie officielle de remise. Aucune démarche séparée.' },
    ],
}
type Contenu = typeof DEFAULT_NATIONALITE_VIP
const CLE_CONTENU = 'page-sections:nationalite-vip'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function NationaliteVipScreen({ navigation }: { navigation: any }) {
    const { t } = useLang()
    const [partie, setPartie] = useState<Partie>('apercu')
    const [rdv, setRdv] = useState(false)
    const [q1, setQ1] = useState<boolean | null>(null)
    const [q2, setQ2] = useState<boolean | null>(null)
    const [c, setC] = useState<Contenu>(() => ({ ...DEFAULT_NATIONALITE_VIP, ...etatMemorise<Partial<Contenu>>(CLE_CONTENU, {}) }))

    useEffect(() => {
        void avecMemoire<Partial<Contenu>>(
            CLE_CONTENU,
            async () => {
                const { data, error } = await supabase.from('page_sections').select('content')
                    .eq('page', 'nationalite-vip').eq('section_key', 'page_content').eq('is_active', true).limit(1)
                if (error) throw new Error(error.message)
                return (data?.[0]?.content as Partial<Contenu> | undefined) ?? null
            },
            (admin) => setC({ ...DEFAULT_NATIONALITE_VIP, ...admin }),
        )
    }, [])

    /* La demande du client : /api/mobile/dossiers lu à chaque ouverture (mémoire en repli). */
    const demande = useDossierNationalite()
    const etatDemande = demande ? MOT_ETAPE[statutAffiche(demande.status, demande.progress)] : null

    const verdict = q1 === null || q2 === null ? null : q1 && q2 ? t('Profil a priori éligible') : t('Un conseiller peut étudier votre situation')

    const action = demande
        ? { libelle: t('Suivre ma demande'), onPress: () => allerOnglet(navigation, 'Dossier') }
        : { libelle: t('Commencer ma demande'), onPress: () => navigation.navigate('NationaliteForm') }

    const oui = (q: boolean | null, set: (v: boolean) => void, intitule: string) => (
        <Section titre={t(intitule)}>
            <Groupe role="radiogroup" libelle={t(intitule)}>
                <Ligne type="radio" titre={t('Oui')} coche={q === true} onPress={() => set(true)} />
                <Ligne type="radio" titre={t('Non')} coche={q === false} onPress={() => set(false)} />
            </Groupe>
        </Section>
    )

    return (
        <>
            <FicheService
                titre={t('Nationalité béninoise')}
                sousTitre={t('Accompagnement complet, gratuit, agence agréée')}
                photo={require('../../../assets/services/attestation.jpg')}
                navigation={navigation}
                partage="Nationalité béninoise : accompagnement complet par Retour Gagnant : https://www.retourgagnantbenin.bj/services/nationalite-beninoise"
                action={action}
            >
                <View style={{ marginTop: espace.e4, marginHorizontal: espace.marge }}>
                    <Segmente<Partie>
                        libelle={t('Parties de la fiche')}
                        valeur={partie}
                        onChange={setPartie}
                        segments={[
                            { cle: 'apercu', libelle: t('Aperçu') },
                            { cle: 'pieces', libelle: t('Pièces') },
                            { cle: 'questions', libelle: t('Questions') },
                        ]}
                    />
                </View>

                {partie === 'apercu' ? (
                    <>
                        <Paragraphe>{t(c.hero_subtitle)}</Paragraphe>
                        {demande && etatDemande ? (
                            <Section titre={t('Votre demande')}>
                                <Groupe><Ligne titre={t('Nationalité béninoise')} sous={etatDemande} onPress={() => allerOnglet(navigation, 'Dossier')} /></Groupe>
                            </Section>
                        ) : null}
                        <Faits lignes={[{ titre: t('Accompagnement'), valeur: t('Gratuit') }, { titre: t('Passeport'), valeur: t('Inclus') }]} />
                        <Etapes titre={t('Comment ça se passe')} etapes={c.etapes.map(e => ({ titre: t(e.title), desc: t(e.desc) }))} />
                        {oui(q1, setQ1, c.elig_q1)}
                        {oui(q2, setQ2, c.elig_q2)}
                        <Section titre={t('Suis-je concerné(e) ?')} pied={t(c.elig_intro)}>
                            <Groupe><Ligne type="valeur" titre={verdict ?? t('Répondez aux deux questions')} /></Groupe>
                        </Section>
                        <Section>
                            <Groupe><Ligne titre={t('Réserver un créneau')} sous={t('Premier appel de 15 min gratuit')} picto="calendrier" onPress={() => setRdv(true)} /></Groupe>
                        </Section>
                    </>
                ) : partie === 'pieces' ? (
                    <>
                        {demande?.documents?.length ? (
                            <Section titre={t('Vos pièces déposées')}>
                                <Groupe>
                                    {demande.documents.map(d => (
                                        <Ligne
                                            key={d.id}
                                            type="valeur"
                                            titre={(d.doc_key && d.libelle) || d.file_name || t('Pièce sans nom')}
                                            sous={d.created_at ? dateLongue(new Date(d.created_at), { day: 'numeric', month: 'long', year: 'numeric' }) : undefined}
                                        />
                                    ))}
                                </Groupe>
                            </Section>
                        ) : null}
                        <ListeSimple titre={t('Pièces à fournir')} items={c.documents.map(d => t(d))} pied={t(c.documents_note.replace(/^\*\s*/, ''))} />
                    </>
                ) : (
                    <Questions titre={t('Questions fréquentes')} items={c.faq.map(f => ({ q: t(f.q), r: t(f.r) }))} />
                )}
            </FicheService>

            <FeuilleRdvService visible={rdv} onFermer={() => setRdv(false)} service="Nationalité béninoise" />
        </>
    )
}
