/* Fiche de service du canon G (g-services\gs-*.html, g-android-service.html).
   · Couverture : dessin sur bleu nuit (motif) OU vraie photo sous voile uni ;
     titre posé dessus ; retour et menu « Plus » en ronds sur la couverture.
   · Corps : sections empilées (lignes groupées, étapes numérotées, questions en
     divulgation), parties en contrôle segmenté quand la fiche en a.
   · Pied : barre d'action collée en bas (une seule action verte) ; la barre
     d'onglets est donc masquée (notes-g § 4, cas c).
   · Menu « Plus » : Écrire à l'équipe RGB, Partager la fiche. */

import React, { useCallback, useState } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import { Image, type ImageSourcePropType, Modal, Pressable, Share, StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { cibles, couleurs, espace, rayons, texte } from '../../config/theme'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { allerOnglet } from '../../navigation/aller'
import { Bouton, BoutonRond } from './Bouton'
import { BarreCouverture, FondCouverture, TexteCouverture, useCouverture } from './Couverture'
import { Dessin, type MotifService } from './Dessin'
import { Groupe, Ligne, Section } from './Liste'
import { Picto } from './Picto'

const HAUTEUR_COUVERTURE = 304

export interface ActionFiche {
    libelle: string
    onPress: () => void
    desactive?: boolean
    raison?: string
    chargement?: boolean
}

export interface FicheServiceProps {
    titre: string
    sousTitre?: string
    motif?: MotifService
    photo?: ImageSourcePropType
    /** Largeur / hauteur d'une photo en hauteur : calée en haut, elle ne perd pas la tête du sujet. */
    photoRatio?: number
    /** Objet détouré (passeport) : montré entier sur fond clair, jamais recadré. */
    objet?: ImageSourcePropType
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    navigation: any
    /** Message du partage (« Partager la fiche »). */
    partage: string
    action?: ActionFiche
    /** Texte à gauche de l'action (prix lu en base, état du devis). */
    resume?: { libelle: string; valeur: string }
    children: React.ReactNode
}

export function FicheService({ titre, sousTitre, motif, photo, photoRatio, objet, navigation, partage, action, resume, children }: FicheServiceProps) {
    const insets = useSafeAreaInsets()
    const { t } = useLang()
    const [menu, setMenu] = useState(false)
    /* Sans dessin, photo ni objet (fiche de repli) : pas de couverture noire vide,
       le titre se pose sur fond clair sous les boutons ronds. */
    const sansVisuel = !motif && !photo && !objet
    const clair = !!objet || sansVisuel
    const avecAction = !!action
    const couv = useCouverture(sansVisuel ? insets.top + 160 : HAUTEUR_COUVERTURE + insets.top)

    /* Barre d'action collée en bas : la barre d'onglets se masque (notes-g § 4, cas c). */
    useFocusEffect(useCallback(() => {
        if (!avecAction) return undefined
        const parent = navigation.getParent?.()
        parent?.setOptions({ tabBarStyle: { display: 'none' } })
        return () => parent?.setOptions({ tabBarStyle: undefined })
    }, [navigation, avecAction]))


    return (
        <View style={styles.page}>
            <Animated.ScrollView onScroll={couv.onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: (action ? 148 : 32) + insets.bottom }} showsVerticalScrollIndicator={false}>
                {!sansVisuel ? (
                    <View style={[styles.couverture, clair && styles.couvertureClaire, { height: HAUTEUR_COUVERTURE + insets.top }]}>
                        <FondCouverture couv={couv}>
                        {motif ? <Dessin motif={motif} /> : null}
                        {photo ? <Image source={photo} style={photoRatio ? [styles.photoHaute, { aspectRatio: photoRatio }] : styles.photo} resizeMode="cover" accessible={false} /> : null}
                        {photo ? <View style={styles.voile} /> : null}
                        {objet ? <Image source={objet} style={styles.objet} resizeMode="contain" accessible={false} /> : null}
                        </FondCouverture>
                        {!clair ? (
                            <View style={styles.texte}><TexteCouverture couv={couv}>
                                <Text textBreakStrategy="balanced" style={[texte.grandTitre, { color: couleurs.surEncre }]} accessibilityRole="header">{titre}</Text>
                                {sousTitre ? <Text style={[texte.sous, { color: couleurs.surEncre }]}>{sousTitre}</Text> : null}
                            </TexteCouverture></View>
                        ) : null}
                    </View>
                ) : null}
                {clair ? (
                    <View style={[styles.titreSous, sansVisuel && { paddingTop: insets.top + cibles.min + espace.e6 }]}>
                        <Text textBreakStrategy="balanced" style={[texte.grandTitre, { color: couleurs.texte }]} accessibilityRole="header">{titre}</Text>
                        {sousTitre ? <Text style={[texte.sous, { color: couleurs.texte2 }]}>{sousTitre}</Text> : null}
                    </View>
                ) : null}
                <View style={styles.corps}>{children}</View>
            </Animated.ScrollView>

            <BarreCouverture
                couv={couv}
                titre={titre}
                claire={clair}
                onRetour={() => navigation.goBack()}
                droite={surPhoto => <BoutonRond picto="points-v" libelle={t('Plus d’actions : écrire à l’équipe RGB, partager la fiche')} onPress={() => setMenu(true)} surPhoto={surPhoto} />}
            />

            {action ? (
                <View style={[styles.pied, { paddingBottom: insets.bottom + espace.e3 }]}>
                    {resume ? (
                        <View style={styles.resume} accessible accessibilityLabel={`${resume.libelle} : ${resume.valeur}`}>
                            <Text style={[texte.note, { color: couleurs.texte2 }]}>{resume.libelle}</Text>
                            <Text style={[texte.corpsFort, { color: couleurs.texte }]}>{resume.valeur}</Text>
                        </View>
                    ) : null}
                    <Bouton libelle={action.libelle} onPress={action.onPress} desactive={action.desactive} raison={action.raison} chargement={action.chargement} plein />
                </View>
            ) : null}

            <Modal visible={menu} transparent animationType="fade" onRequestClose={() => setMenu(false)}>
                {/* Voile en frère du menu, pas en parent : un parent pressable regrouperait les lignes
                    du menu en un seul élément pour VoiceOver. */}
                <View style={styles.voileMenu}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenu(false)} accessibilityRole="button" accessibilityLabel={t('Fermer le menu')} />
                    <View style={[styles.menu, { marginTop: insets.top + cibles.min + espace.e3 }]}>
                        <Ligne
                            titre={t('Écrire à l’équipe RGB')}
                            picto="bulle"
                            onPress={() => { setMenu(false); allerOnglet(navigation, 'Messages') }}
                        />
                        <Ligne
                            titre={t('Partager la fiche')}
                            picto="partager"
                            onPress={() => { setMenu(false); Share.share({ message: partage }).catch(() => {}) }}
                        />
                    </View>
                </View>
            </Modal>
        </View>
    )
}

/* ───────── éléments de corps, communs à toutes les fiches ───────── */

export function Paragraphe({ children }: { children: string }) {
    return <Text style={[texte.corps, styles.para]}>{children}</Text>
}

/** Ligne de compte du canon (g-nationalite-identite.html) : nom, e-mail, « Modifier » ;
    le téléphone connu en dessous. Ce que le compte sait n'est jamais redemandé. */
export function LigneCompte({ onModifier }: { onModifier: () => void }) {
    const { profile } = useAuth()
    const { t } = useLang()
    const nom = `${profile?.prenom || ''} ${profile?.nom || ''}`.trim()
    return (
        <Groupe>
            <Ligne
                titre={nom || profile?.email || t('Compte')}
                sous={nom ? profile?.email : undefined}
                picto="personne"
                droite={<Text style={[texte.corpsFort, { color: couleurs.texte }]}>{t('Modifier')}</Text>}
                accessibilityLabel={`${nom} ${profile?.email ?? ''}. ${t('Modifier')}`}
                onPress={onModifier}
            />
            {profile?.phone ? <Ligne type="valeur" titre={t('Téléphone')} valeur={profile.phone} /> : null}
        </Groupe>
    )
}

/** Faits clés en lignes libellé / valeur. */
export function Faits({ lignes }: { lignes: { titre: string; valeur?: string; sous?: string }[] }) {
    return (
        <Section>
            <Groupe>
                {lignes.map(l => <Ligne key={l.titre} type="valeur" titre={l.titre} valeur={l.valeur} sous={l.sous} />)}
            </Groupe>
        </Section>
    )
}

export function ListeSimple({ titre, items, pied }: { titre: string; items: string[]; pied?: string }) {
    return (
        <Section titre={titre} pied={pied}>
            <Groupe>
                {items.map(i => <Ligne key={i} type="valeur" titre={i} />)}
            </Groupe>
        </Section>
    )
}

export function Etapes({ titre, etapes }: { titre: string; etapes: { titre: string; desc?: string }[] }) {
    return (
        <Section titre={titre}>
            <Groupe>
                {etapes.map((e, i) => (
                    <View key={e.titre} style={styles.etape} accessible accessibilityLabel={`${i + 1}. ${e.titre}. ${e.desc ?? ''}`}>
                        <View style={styles.numero}><Text style={[texte.corpsFort, { color: couleurs.indicateurEncre }]}>{i + 1}</Text></View>
                        <View style={styles.etapeTexte}>
                            <Text style={[texte.corpsFort, { color: couleurs.texte }]}>{e.titre}</Text>
                            {e.desc ? <Text style={[texte.sous, { color: couleurs.texte2 }]}>{e.desc}</Text> : null}
                        </View>
                    </View>
                ))}
            </Groupe>
        </Section>
    )
}

/** Questions en divulgation : une seule ouverte à la fois, aucune ouverte d'office. */
export function Questions({ titre, items }: { titre: string; items: { q: string; r: string }[] }) {
    const [ouverte, setOuverte] = useState<number | null>(null)
    return (
        <Section titre={titre}>
            <Groupe>
                {items.map((f, i) => {
                    const ouvert = ouverte === i
                    return (
                        <View key={f.q}>
                            <Pressable
                                onPress={() => setOuverte(ouvert ? null : i)}
                                accessibilityRole="button"
                                accessibilityState={{ expanded: ouvert }}
                                android_ripple={{ color: couleurs.presse }}
                                style={styles.question}
                            >
                                <Text style={[texte.corpsFort, styles.questionTexte]}>{f.q}</Text>
                                <Picto name={ouvert ? 'chevron-h' : 'chevron-b'} size={20} color={couleurs.texte2} />
                            </Pressable>
                            {ouvert ? <Text style={[texte.sous, styles.reponse]}>{f.r}</Text> : null}
                        </View>
                    )
                })}
            </Groupe>
        </Section>
    )
}

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: couleurs.fond },
    couverture: { backgroundColor: couleurs.emblemeFond, justifyContent: 'flex-end', overflow: 'hidden' },
    couvertureClaire: { backgroundColor: couleurs.surface },
    photo: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
    photoHaute: { position: 'absolute', top: 0, left: 0, width: '100%' },
    /* Voile UNI (aucun dégradé) : texte blanc lisible quelle que soit la photo. */
    voile: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(11,12,12,0.65)' },
    objet: { ...StyleSheet.absoluteFill, width: '100%', height: '100%', transform: [{ scale: 0.8 }] },
    texte: { paddingHorizontal: espace.gouttiere, paddingBottom: espace.e6 },
    titreSous: { paddingHorizontal: espace.gouttiere, paddingTop: espace.e5, gap: espace.e1 },
    corps: { paddingBottom: espace.e4 },
    pied: {
        position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: couleurs.surface,
        paddingHorizontal: espace.marge, paddingTop: espace.e3, gap: espace.e2,
        borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: couleurs.filet,
    },
    resume: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: espace.e1 },
    para: { color: couleurs.texte2, paddingHorizontal: espace.marge + espace.e1, marginTop: espace.e5 },
    etape: { flexDirection: 'row', gap: espace.e4, padding: espace.e4 },
    numero: { width: 32, height: 32, borderRadius: 16, backgroundColor: couleurs.indicateur, alignItems: 'center', justifyContent: 'center' },
    etapeTexte: { flex: 1, gap: espace.e1 },
    question: { minHeight: cibles.ligne, flexDirection: 'row', alignItems: 'center', gap: espace.e3, paddingHorizontal: espace.e4, paddingVertical: espace.e2 },
    questionTexte: { flex: 1, color: couleurs.texte },
    reponse: { color: couleurs.texte2, paddingHorizontal: espace.e4, paddingBottom: espace.e4 },
    voileMenu: { flex: 1, backgroundColor: 'rgba(0,0,0,0.12)', alignItems: 'flex-end' },
    menu: { marginRight: espace.e3, width: 280, backgroundColor: couleurs.surface, borderRadius: rayons.tuile, overflow: 'hidden', elevation: 6 },
})
