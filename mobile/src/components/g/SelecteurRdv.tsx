/* Sélecteur de rendez-vous UNIQUE (notes-g § 3 et § 12.2, g-rendez-vous.html,
   g-android-feuille.html). Feuille au cran large. Ordre : contexte, Jour, Heure,
   façon d'échanger, coordonnées.
   · « À propos de » en lecture seule, seulement si la feuille vient d'une fiche
     (jamais un motif présélectionné).
   · Jours et créneaux fournis par l'appelant (disponibilités du serveur) ; rien
     de choisi d'office ; heures groupées Matin / Après-midi, fuseau écrit.
   · Visio / Présentiel / Téléphone : rien de choisi.
   · Téléphone obligatoire (prérempli si le compte le connaît), motif vide « Choisir ».
   · Bouton inactif dont le libellé dit ce qui manque ; délai unique sous 24 h. */

import React, { useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import { cibles, couleurs, espace, polices, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { localeActuelle } from '../../lib/dates'
import { Bouton } from './Bouton'
import { Champ, ChampChoix } from './Champ'
import { Feuille } from './Feuille'
import { Groupe, Ligne } from './Liste'
import { Picto } from './Picto'
import { ChoixSegmente } from './Segmente'

export type ModeRdv = 'visio' | 'presentiel' | 'telephone'

export interface JourRdv {
    /** AAAA-MM-JJ. */
    date: string
    /** « 09:00 », « 14:30 »… heures libres de Cotonou. */
    creneaux: string[]
}

export interface DemandeRdv { date: string; heure: string; mode: ModeRdv; telephone: string; motif: string; message: string }

export interface SelecteurRdvProps {
    visible: boolean
    onFermer: () => void
    jours: JourRdv[]
    motifs: { cle: string; libelle: string }[]
    /** « Création d'entreprise » : lecture seule, depuis une fiche. */
    contexte?: string
    telephoneInitial?: string
    onEnvoyer: (d: DemandeRdv) => void
    envoi?: boolean
    /** Façon d'échanger déjà choisie sur la fiche (Langues) : jamais redemandée. */
    modeFige?: ModeRdv
}

const selection = () => Haptics.selectionAsync().catch(() => {})

export function SelecteurRdv({ visible, onFermer, jours, motifs, contexte, telephoneInitial = '', onEnvoyer, envoi, modeFige }: SelecteurRdvProps) {
    const { t } = useLang()
    const [date, setDate] = useState<string | null>(null)
    const [heure, setHeure] = useState<string | null>(null)
    const [modeChoisi, setMode] = useState<ModeRdv | null>(null)
    const mode = modeFige ?? modeChoisi
    const [telephone, setTelephone] = useState(telephoneInitial)
    const [motif, setMotif] = useState<string | null>(null)
    const [motifsOuverts, setMotifsOuverts] = useState(false)
    const [message, setMessage] = useState('')

    useEffect(() => {
        if (!visible) return
        setDate(null); setHeure(null); setMode(null); setMotif(null); setMotifsOuverts(false); setMessage('')
        setTelephone(telephoneInitial)
    }, [visible, telephoneInitial])

    const locale = localeActuelle()
    const jourChoisi = jours.find(j => j.date === date)
    const periodes = useMemo(() => {
        const c = jourChoisi?.creneaux ?? []
        return [
            { titre: t('Matin'), heures: c.filter(h => h < '13:00') },
            { titre: t('Après-midi'), heures: c.filter(h => h >= '13:00') },
        ].filter(p => p.heures.length)
    }, [jourChoisi, t])

    const MODES: Record<ModeRdv, string> = { visio: t('Visio'), presentiel: t('Présentiel'), telephone: t('Téléphone') }
    const manque = !date ? t('Choisissez un jour')
        : !heure ? t('Choisissez un créneau')
            : !mode ? t('Choisissez la façon d’échanger')
                : telephone.trim().length < 6 ? t('Indiquez votre téléphone')
                    : !motif ? t('Choisissez un motif') : null
    const motifLibelle = motifs.find(m => m.cle === motif)?.libelle ?? null

    return (
        <Feuille
            visible={visible}
            onFermer={onFermer}
            titre={t('Rendez-vous')}
            crans={['large']}
            fermable={!envoi}
            pied={
                <Bouton
                    libelle={manque ?? t('Demander ce rendez-vous')}
                    desactive={!!manque}
                    chargement={envoi}
                    note={t('Un conseiller confirme votre rendez-vous sous 24 h.')}
                    onPress={() => date && heure && mode && motif && onEnvoyer({ date, heure, mode, telephone: telephone.trim(), motif, message: message.trim() })}
                    plein
                />
            }
        >
            {contexte ? (
                <View style={styles.contexte} accessible accessibilityLabel={`${t('À propos de')} : ${contexte}`}>
                    <Picto name="info" size={18} color={couleurs.texte2} />
                    <Text style={[texte.sous, styles.gris]}>
                        {t('À propos de')} : <Text style={[texte.sous, styles.encre, styles.fort]}>{contexte}</Text>
                    </Text>
                </View>
            ) : null}

            <Text style={[texte.sous, styles.gris, styles.intitule]} accessibilityRole="header">{t('Jour')}</Text>
            {jours.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.jours} accessibilityRole="radiogroup" accessibilityLabel={t('Jour')}>
                    {jours.map(j => {
                        const d = new Date(`${j.date}T12:00:00`)
                        const actif = j.date === date
                        return (
                            <Pressable
                                key={j.date}
                                onPress={() => { setDate(j.date); setHeure(null); selection() }}
                                accessibilityRole="radio"
                                accessibilityState={{ checked: actif }}
                                accessibilityLabel={d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
                                style={[styles.jour, actif && styles.puceActive]}
                            >
                                <Text style={[texte.etiquette, { color: actif ? couleurs.indicateurEncre : couleurs.texte2 }]}>
                                    {d.toLocaleDateString(locale, { weekday: 'short' })}
                                </Text>
                                <Text style={[texte.chiffreJour, { color: actif ? couleurs.indicateurEncre : couleurs.texte }]}>{d.getDate()}</Text>
                                <Text style={[texte.etiquette, { color: actif ? couleurs.indicateurEncre : couleurs.texte2 }]}>
                                    {d.toLocaleDateString(locale, { month: 'short' })}
                                </Text>
                            </Pressable>
                        )
                    })}
                </ScrollView>
            ) : (
                <Text style={[texte.sous, styles.gris]}>{t('Aucune date libre pour le moment. Écrivez-nous dans Messages.')}</Text>
            )}

            <Text style={[texte.sous, styles.gris, styles.intitule]} accessibilityRole="header">{t('Heure')}</Text>
            {!date ? (
                <Text style={[texte.sous, styles.gris]}>{t('Choisissez un jour : ses heures libres s’affichent ici.')}</Text>
            ) : periodes.length ? (
                periodes.map(p => (
                    <View key={p.titre} style={styles.periode}>
                        <Text style={[texte.note, styles.gris]}>{p.titre}</Text>
                        <View style={styles.creneaux} accessibilityRole="radiogroup" accessibilityLabel={p.titre}>
                            {p.heures.map(h => {
                                const actif = h === heure
                                return (
                                    <Pressable
                                        key={h}
                                        onPress={() => { setHeure(h); selection() }}
                                        accessibilityRole="radio"
                                        accessibilityState={{ checked: actif }}
                                        accessibilityLabel={h}
                                        style={[styles.creneau, actif && styles.puceActive]}
                                    >
                                        <Text style={[texte.bouton, { color: actif ? couleurs.indicateurEncre : couleurs.texte }]}>{h}</Text>
                                    </Pressable>
                                )
                            })}
                        </View>
                    </View>
                ))
            ) : (
                <Text style={[texte.sous, styles.gris]}>{t('Plus d’heure libre ce jour-là. Choisissez un autre jour.')}</Text>
            )}
            {date ? <Text style={[texte.note, styles.gris]}>{t('Heures de Cotonou (UTC+1)')}</Text> : null}

            {modeFige ? (
                <View style={styles.contexte} accessible accessibilityLabel={`${t('Façon d’échanger')} : ${MODES[modeFige]}`}>
                    <Picto name="info" size={18} color={couleurs.texte2} />
                    <Text style={[texte.sous, styles.gris]}>
                        {t('Façon d’échanger')} : <Text style={[texte.sous, styles.encre, styles.fort]}>{MODES[modeFige]}</Text>
                    </Text>
                </View>
            ) : (
                <>
                    <Text style={[texte.sous, styles.gris, styles.intitule]} accessibilityRole="header">{t('Comment souhaitez-vous échanger ?')}</Text>
                    <ChoixSegmente<ModeRdv>
                        libelle={t('Comment souhaitez-vous échanger ?')}
                        segments={[
                            { cle: 'visio', libelle: MODES.visio },
                            { cle: 'presentiel', libelle: MODES.presentiel },
                            { cle: 'telephone', libelle: MODES.telephone },
                        ]}
                        valeur={modeChoisi}
                        onChange={m => { setMode(m); selection() }}
                    />
                </>
            )}

            <Text style={[texte.sous, styles.gris, styles.intitule]} accessibilityRole="header">{t('Vos coordonnées')}</Text>
            <View style={styles.champs}>
                <Champ
                    libelle={t('Téléphone ou WhatsApp (obligatoire)')}
                    value={telephone}
                    onChangeText={setTelephone}
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    textContentType="telephoneNumber"
                />
                <ChampChoix
                    libelle={t('Motif (obligatoire)')}
                    valeur={motifLibelle ? t(motifLibelle) : null}
                    ouvert={motifsOuverts}
                    onPress={() => setMotifsOuverts(o => !o)}
                />
                {motifsOuverts ? (
                    <Groupe role="radiogroup" libelle={t('Motif')} style={styles.motifs}>
                        {motifs.map(m => (
                            <Ligne
                                key={m.cle}
                                type="radio"
                                titre={t(m.libelle)}
                                coche={m.cle === motif}
                                onPress={() => { setMotif(m.cle); setMotifsOuverts(false); selection() }}
                            />
                        ))}
                    </Groupe>
                ) : null}
                <Champ
                    libelle={t('Votre message (facultatif)')}
                    value={message}
                    onChangeText={setMessage}
                    multiline
                    maxLength={1000}
                />
            </View>
        </Feuille>
    )
}

const styles = StyleSheet.create({
    contexte: { flexDirection: 'row', alignItems: 'center', gap: espace.e2, marginTop: espace.e1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    fort: { fontFamily: polices.fort },
    intitule: { marginTop: espace.e5, marginBottom: espace.e2 },
    jours: { gap: espace.e2 },
    jour: {
        minWidth: 56, minHeight: 64, paddingVertical: espace.e1, paddingHorizontal: espace.e2,
        borderRadius: 16, borderWidth: 1, borderColor: couleurs.contour, alignItems: 'center', justifyContent: 'center',
    },
    puceActive: { backgroundColor: couleurs.indicateur, borderColor: couleurs.indicateur },
    periode: { gap: espace.e2, marginBottom: espace.e3 },
    creneaux: { flexDirection: 'row', flexWrap: 'wrap', gap: espace.e2 },
    creneau: {
        minWidth: 76, minHeight: cibles.min, borderRadius: 12, borderWidth: 1, borderColor: couleurs.contour,
        alignItems: 'center', justifyContent: 'center', paddingHorizontal: espace.e3,
    },
    champs: { gap: espace.e4, paddingTop: espace.e2 },
    motifs: { borderWidth: 1, borderColor: couleurs.filet },
})
