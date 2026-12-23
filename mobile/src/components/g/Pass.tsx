/* Pass unique, séjour ET billet (notes-g § 2, g-pass.html). Plein écran encre.
   · Couverture : vraie photo + voile UNI (aucun dégradé), titre, lieu, grand chiffre
     (séjour : voyageur « 1 » jaune « sur 2 » ; billet : jour de l'événement + mois + heure).
   · Champs (Arrivée, Départ, Appartement / Billet, Porteur), QR sur blanc pur
     (react-native-qrcode-svg), code au format réel en mono.
   · Luminosité de l'écran au maximum tant que le QR est affiché (expo-brightness),
     rendue à la fermeture.
   · Billet passé : coche + « Passé · scanné » à la place du QR. Séjour sans
     réservation : « Pas encore de pass ».
   · Pas de bouton Wallet (décision de Kevin : laissé de côté). */

import React, { useEffect } from 'react'
import { Image, Platform, ScrollView, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import QRCode from 'react-native-qrcode-svg'
import * as Brightness from 'expo-brightness'
import { couleurs, espace, palette, polices, rayons, remplir, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { useBarreRetours } from '../../lib/feedback'
import { Bouton, BoutonRond } from './Bouton'
import { Embleme } from './Embleme'
import { Picto } from './Picto'

export interface ChampPass { libelle: string; valeur: string }

export interface PassProps {
    type: 'sejour' | 'billet'
    titre: string
    lieu: string
    photo?: ImageSourcePropType
    /** Séjour : voyageur N sur M. */
    voyageur?: { rang: number; total: number }
    /** Billet : « 15 », « juin », « 19:00 ». */
    date?: { jour: string; mois: string; heure?: string }
    champs: ChampPass[]
    /** Valeur du QR et code lisible (SEJ-…, RGB-XXXX-…). */
    code?: string
    /** Texte du QR quand il diffère du code affiché (billet : texte signé par le serveur). Tracé sans réseau. */
    qr?: string
    /** Secours : QR dessiné par le serveur, quand son texte n'a pas été fourni. */
    qrUri?: string
    aide?: string
    etat?: 'valide' | 'passe' | 'attente'
    onFermer: () => void
    onPartager?: () => void
    onVoirOccasion?: () => void
}

/** Luminosité max pendant l'affichage du QR, restaurée ensuite. */
function useLuminositeMax(actif: boolean) {
    useEffect(() => {
        if (!actif || Platform.OS === 'web') return
        let avant: number | null = null
        let vivant = true
        Brightness.getBrightnessAsync()
            .then(v => { avant = v; if (vivant) return Brightness.setBrightnessAsync(1) })
            .catch(() => {})
        return () => {
            vivant = false
            if (avant != null) Brightness.setBrightnessAsync(avant).catch(() => {})
            else if (Platform.OS === 'android') Brightness.restoreSystemBrightnessAsync().catch(() => {})
        }
    }, [actif])
}

export function Pass({
    type, titre, lieu, photo, voyageur, date, champs, code, qr, qrUri, aide, etat = 'valide', onFermer, onPartager, onVoirOccasion,
}: PassProps) {
    const { t } = useLang()
    const insets = useSafeAreaInsets()
    useLuminositeMax(etat === 'valide' && !!code)
    /* Le pass s'ouvre dans sa propre fenêtre : sans hôte, un message d'erreur resterait caché derrière. */
    const barreRetours = useBarreRetours(true, insets.bottom + espace.e4)

    return (
        <View style={styles.ecran}>
            <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + espace.e8 }}>
                <View style={[styles.couverture, { paddingTop: insets.top }]}>
                    {photo ? <Image source={photo} style={remplir} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
                    <View style={[StyleSheet.absoluteFill, styles.voile]} />
                    <View style={styles.nav}>
                        <BoutonRond picto="croix" libelle={t('Fermer')} onPress={onFermer} surPhoto />
                        {onPartager ? <BoutonRond picto="partager" libelle={t('Partager')} onPress={onPartager} surPhoto /> : null}
                    </View>
                    <View style={styles.emetteur}>
                        <Embleme taille={36} />
                        <Text style={[texte.etiquette, styles.blanc]}>Retour Gagnant Bénin</Text>
                    </View>
                    <View style={styles.couvTexte}>
                        <Text textBreakStrategy="balanced" style={[texte.grandTitre, styles.blanc]} accessibilityRole="header">{titre}</Text>
                        <Text style={[texte.corps, styles.blanc]}>{lieu}</Text>
                        {type === 'sejour' && voyageur ? (
                            <View style={styles.recit} accessible accessibilityLabel={`${t('Voyageur')} ${voyageur.rang} ${t('sur')} ${voyageur.total}`}>
                                <Text style={[styles.chiffre, { color: palette.jaune }]}>{voyageur.rang}</Text>
                                <View>
                                    <Text style={[texte.titreFort, styles.blanc]}>{t('sur')} {voyageur.total}</Text>
                                    <Text style={[texte.sous, styles.blanc2]}>{t('Voyageur')}</Text>
                                </View>
                            </View>
                        ) : null}
                        {type === 'billet' && date ? (
                            <View style={styles.recit} accessible accessibilityLabel={`${date.jour} ${date.mois}${date.heure ? `, ${date.heure}` : ''}`}>
                                <Text style={[styles.chiffreDate, styles.blanc]}>{date.jour}</Text>
                                <View>
                                    <Text style={[texte.titreFort, styles.blanc]}>{date.mois}</Text>
                                    {date.heure ? <Text style={[texte.sous, styles.blanc2]}>{date.heure}</Text> : null}
                                </View>
                            </View>
                        ) : null}
                    </View>
                </View>

                {champs.length ? (
                    <View style={styles.champs}>
                        {champs.map(c => (
                            <View key={c.libelle} style={styles.champ} accessible accessibilityLabel={`${c.libelle} : ${c.valeur}`}>
                                <Text style={[texte.note, styles.gris2]}>{c.libelle}</Text>
                                <Text style={[texte.corpsFort, styles.blanc]}>{c.valeur}</Text>
                            </View>
                        ))}
                    </View>
                ) : null}

                {etat === 'valide' && code ? (
                    <View style={styles.qrBloc}>
                        <View style={styles.qr} accessible accessibilityRole="image" accessibilityLabel={t('Code QR du pass')}>
                            {qrUri ? <Image source={{ uri: qrUri }} style={{ width: 208, height: 208 }} accessibilityIgnoresInvertColors /> : <QRCode value={qr ?? code} size={208} color={palette.noir} backgroundColor={palette.blanc} ecl="M" />}
                        </View>
                        <Text style={[texte.mono, styles.blanc]} selectable>{code}</Text>
                        {aide ? <Text style={[texte.note, styles.gris2, styles.centre]}>{aide}</Text> : null}
                    </View>
                ) : etat === 'passe' ? (
                    <View style={styles.etat}>
                        <View style={styles.rondPasse}><Picto name="coche" size={28} color={couleurs.surEncre} strokeWidth={2.2} /></View>
                        <Text style={[texte.titreFort, styles.blanc]}>{t('Passé · scanné')}</Text>
                        <Text style={[texte.sous, styles.gris2, styles.centre]}>{t('Ce billet a servi à l’entrée. Il reste ici pour mémoire.')}</Text>
                    </View>
                ) : (
                    <View style={styles.etat}>
                        <Text style={[texte.titreFort, styles.blanc]}>{t('Pas encore de pass')}</Text>
                        <Text style={[texte.sous, styles.gris2, styles.centre]}>{t('Votre pass apparaîtra ici après la réservation.')}</Text>
                        {onVoirOccasion ? <Bouton libelle={t('Voir le séjour')} onPress={onVoirOccasion} /> : null}
                    </View>
                )}
            </ScrollView>
            {barreRetours}
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.encre },
    couverture: { minHeight: 420, justifyContent: 'space-between', overflow: 'hidden', backgroundColor: couleurs.encre2 },
    voile: { backgroundColor: 'rgba(0,0,0,0.56)' },
    nav: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: espace.e2, paddingTop: espace.e2 },
    emetteur: { flexDirection: 'row', alignItems: 'center', gap: espace.e2, paddingHorizontal: espace.e5, marginTop: espace.e2 },
    couvTexte: { paddingHorizontal: espace.e5, paddingBottom: espace.e6, gap: espace.e1 },
    recit: { flexDirection: 'row', alignItems: 'flex-end', gap: espace.e3, marginTop: espace.e2 },
    chiffre: { fontFamily: polices.fort, fontSize: 104, lineHeight: 104, letterSpacing: -4, fontVariant: ['tabular-nums'] },
    chiffreDate: { fontFamily: polices.fort, fontSize: 76, lineHeight: 80, letterSpacing: -3, fontVariant: ['tabular-nums'] },
    blanc: { color: couleurs.surEncre },
    blanc2: { color: couleurs.surEncre2 },
    gris2: { color: couleurs.surEncre2 },
    centre: { textAlign: 'center' },
    champs: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: espace.e5, paddingTop: espace.e5, rowGap: espace.e4 },
    champ: { width: '50%', gap: 2, paddingRight: espace.e3 },
    qrBloc: { alignItems: 'center', gap: espace.e3, marginTop: espace.e6, paddingHorizontal: espace.e5 },
    qr: { backgroundColor: palette.blanc, padding: espace.e4, borderRadius: rayons.tuile },
    etat: { alignItems: 'center', gap: espace.e3, marginTop: espace.e8, paddingHorizontal: espace.e6 },
    rondPasse: { width: 56, height: 56, borderRadius: 28, backgroundColor: couleurs.action, alignItems: 'center', justifyContent: 'center' },
})
