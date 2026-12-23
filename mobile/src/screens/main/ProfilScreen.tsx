/* Compte (carte-g n° 13, g-compte.html) : contenu de l'onglet Compte, rendu DANS CompteScreen
   (le grand titre, le défilement et la marge basse viennent d'EcranRacine). Une ligne = le titre de l'écran qu'elle ouvre.
   Ligne de compte unique (nom, e-mail), « Ce que l'agence vous envoie » (Factures et devis,
   propositions de séjour, Documents), Votre famille (arbre généalogique, toujours là : l'équipe
   peut l'affecter sans dossier), Boutique, Connexion et sécurité, Aide et informations,
   Se déconnecter avec confirmation. Billets : Séjours ; rendez-vous : Messages. */

import React, { useCallback, useMemo, useState } from 'react'
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import * as ImagePicker from 'expo-image-picker'
import * as FileSystem from 'expo-file-system/legacy'
import { decode } from 'base64-arraybuffer'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { supabase } from '../../config/supabase'
import { couleurs, espace, polices } from '../../config/theme'
import { choose, confirm, toast } from '../../lib/feedback'
import { cleDocuments, estATraiter, lireDocumentsServeur, type Invoice } from '../../lib/documents-liste'
import { compterRetrouvees, useArbreFamille } from '../../lib/arbre-famille'
import { avecMemoire, etatMemorise } from '../../lib/memoire'
import { attendReponse, usePropositions } from '../../lib/propositions'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import LanguagePicker from '../../components/LanguagePicker'
import { Statut } from '../../components/g/Badge'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Picto } from '../../components/g/Picto'

type Nav = NativeStackNavigationProp<RootStackParamList>

export default function ProfilScreen() {
    const { profile, signOut, refreshProfile } = useAuth()
    const navigation = useNavigation<Nav>()
    const { langConfig, t } = useLang()
    const [langueOuverte, setLangueOuverte] = useState(false)
    const [envoiPhoto, setEnvoiPhoto] = useState(false)

    /* Nombre de documents à traiter : même source que « Factures et devis ». */
    const cleDocs = cleDocuments(profile?.id)
    const [docs, setDocs] = useState<Invoice[]>(() => etatMemorise<Invoice[]>(cleDocs, []))
    const { propositions, charger: lirePropositions } = usePropositions()
    const famille = useArbreFamille()
    const lireArbre = famille.charger
    useFocusEffect(useCallback(() => {
        if (!profile) return
        void avecMemoire<Invoice[]>(cleDocs, lireDocumentsServeur, liste => setDocs(liste), { fraicheurMs: 10_000 })
        void lirePropositions()
        void lireArbre()
    }, [profile, cleDocs, lirePropositions, lireArbre]))
    const aLire = propositions.filter(attendReponse).length
    const retrouvees = compterRetrouvees(famille.personnes)
    const etatArbre = !famille.arbre ? t('Vos ancêtres, génération après génération')
        : retrouvees > 1 ? t('{n} personnes retrouvées', { n: String(retrouvees) })
            : retrouvees === 1 ? t('1 personne retrouvée') : t('En préparation par l’équipe')
    const aTraiter = useMemo(() => docs.filter(estATraiter).length, [docs])

    const nom = [profile?.prenom, profile?.nom].filter(Boolean).join(' ')
    const initiales = `${(profile?.prenom ?? '').charAt(0)}${(profile?.nom ?? '').charAt(0)}`.toUpperCase()

    /* Photo de profil : galerie ou appareil photo, envoyée au stockage « avatars ». */
    const envoyerPhoto = async (asset: ImagePicker.ImagePickerAsset) => {
        const userId = profile?.id
        if (!userId) return
        setEnvoiPhoto(true)
        try {
            const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 })
            const ext = asset.uri.split('.').pop()?.toLowerCase() || 'jpg'
            const chemin = `${userId}/avatar_${userId}_${Date.now()}.${ext}`
            const { error: errEnvoi } = await supabase.storage.from('avatars')
                .upload(chemin, decode(base64), { contentType: asset.mimeType || `image/${ext}`, upsert: true })
            if (errEnvoi) throw errEnvoi
            const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(chemin)
            /* Erreur (ou 0 ligne sous RLS) : la photo est déposée mais le profil ne pointe pas
               dessus, on le dit au lieu d'afficher « mise à jour ». */
            const { data: maj, error: errProfil } = await supabase.from('client_profiles').update({
                avatar_url: publicUrl, avatar_type: 'photo', avatar_preset: null,
            }).eq('id', userId).select('id')
            if (errProfil) throw errProfil
            if (!maj || maj.length === 0) throw new Error('profil introuvable (0 ligne mise à jour)')
            await refreshProfile()
            toast(t('Photo mise à jour'), t('Votre photo de profil a été modifiée avec succès.'))
        } catch (e: unknown) {
            if (__DEV__) console.warn('[Profil] photo', e)
            toast(t('Erreur'), t('La photo n’a pas pu être enregistrée. Vérifiez votre connexion, puis réessayez.'))
        } finally {
            setEnvoiPhoto(false)
        }
    }

    const choisirPhoto = async (camera: boolean) => {
        const { status } = camera
            ? await ImagePicker.requestCameraPermissionsAsync()
            : await ImagePicker.requestMediaLibraryPermissionsAsync()
        if (status !== 'granted') {
            toast(t('Permission requise'), camera ? t('Accès à la caméra refusé.') : t("Veuillez autoriser l’accès à votre galerie dans les paramètres de l’application."))
            return
        }
        const r = camera
            ? await ImagePicker.launchCameraAsync({ allowsEditing: true, aspect: [1, 1], quality: 0.7 })
            : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 })
        if (!r.canceled && r.assets[0]) await envoyerPhoto(r.assets[0])
    }

    const changerPhoto = () => choose({
        title: t('Photo de profil'),
        message: t('Choisissez une option'),
        cancelLabel: t('Annuler'),
        options: [
            { label: t('Prendre une photo'), onPress: () => choisirPhoto(true) },
            { label: t('Choisir dans la galerie'), onPress: () => choisirPhoto(false) },
        ],
    })

    const deconnexion = () => confirm({
        title: t('Se déconnecter ?'),
        confirmLabel: t('Se déconnecter'),
        cancelLabel: t('Annuler'),
        destructive: true,
        onConfirm: signOut,
    })

    const avatar = envoiPhoto
        ? <View style={styles.avatar}><ActivityIndicator color={couleurs.action} /></View>
        : profile?.avatar_url
            ? <Image source={{ uri: profile.avatar_url }} style={styles.avatar} accessibilityIgnoresInvertColors />
            : (
                <View style={styles.avatar}>
                    {initiales
                        ? <Text style={styles.initiales} allowFontScaling={false}>{initiales}</Text>
                        : <Picto name="personne" size={28} color={couleurs.texte} />}
                </View>
            )

    return (
        <>
            <Section style={styles.premiere}>
                <Groupe>
                    <Ligne
                        titre={nom || t('Profil')}
                        sous={profile?.email || undefined}
                        droite={avatar}
                        accessibilityLabel={`${t('Profil')} : ${nom}, ${profile?.email ?? ''}. ${t('Modifier')}`}
                        onPress={() => navigation.navigate('EditProfil')}
                    />
                    <Ligne titre={t('Photo de profil')} sous={t('Prendre une photo ou choisir dans la galerie')} picto="camera" onPress={changerPhoto} />
                </Groupe>
            </Section>

            <Section titre={t('Ce que l’agence vous envoie')}>
                <Groupe>
                    <Ligne
                        titre={t('Factures et devis')}
                        sous={t('À signer, à régler, reçus')}
                        picto="recu"
                        droite={aTraiter > 0 ? <Statut etat="attente" libelle={`${aTraiter} ${t('à traiter')}`} /> : undefined}
                        accessibilityLabel={`${t('Factures et devis')}${aTraiter > 0 ? `, ${aTraiter} ${t('à traiter')}` : ''}`}
                        onPress={() => navigation.navigate('Invoices')}
                    />
                    <Ligne
                        titre={t('Propositions de séjour')}
                        sous={t('Votre voyage, chiffré par l’agence')}
                        picto="valise"
                        droite={aLire > 0 ? <Statut etat="attente" libelle={`${aLire} ${t('à lire')}`} /> : undefined}
                        accessibilityLabel={`${t('Propositions de séjour')}${aLire > 0 ? `, ${aLire} ${t('à lire')}` : ''}`}
                        onPress={() => navigation.navigate('MesPropositions')}
                    />
                    <Ligne
                        titre={t('Documents')}
                        sous={t('Attestations, récapitulatifs, contrats signés')}
                        picto="document"
                        onPress={() => navigation.navigate('Documents')}
                    />
                </Groupe>
            </Section>

            <Section titre={t('Votre famille')}>
                <Groupe>
                    <Ligne titre={t('Arbre généalogique')} sous={etatArbre} picto="arbre" onPress={() => navigation.navigate('Genealogie')} />
                </Groupe>
            </Section>

            <Section titre={t('Boutique')}>
                <Groupe>
                    <Ligne titre={t('Voir les pièces en vente')} picto="sac" onPress={() => navigation.navigate('Boutique')} />
                    <Ligne titre={t('Mes commandes')} sous={t('Suivi et livraison')} picto="recu" onPress={() => navigation.navigate('Orders')} />
                </Groupe>
            </Section>

            <Section>
                <Groupe>
                    <Ligne
                        titre={t('Connexion et sécurité')}
                        sous={t('Double authentification, suppression du compte')}
                        picto="cadenas"
                        onPress={() => navigation.navigate('Security')}
                    />
                    <Ligne
                        titre={t('Langue de l’application')}
                        valeur={langConfig.nativeLabel}
                        picto="globe"
                        onPress={() => setLangueOuverte(true)}
                    />
                </Groupe>
            </Section>

            <Section titre={t('Aide et informations')}>
                <Groupe>
                    <Ligne titre={t('Aide')} sous={t('Questions fréquentes')} picto="aide" onPress={() => navigation.navigate('FAQ')} />
                    <Ligne titre={t('À propos')} sous={t('Retour Gagnant Bénin, l’agence')} picto="info" onPress={() => navigation.navigate('About')} />
                    <Ligne titre={t('Mentions légales')} picto="document" onPress={() => navigation.navigate('Legal')} />
                </Groupe>
            </Section>

            <Section>
                <Groupe>
                    <Ligne titre={t('Se déconnecter')} picto="deconnexion" onPress={deconnexion} />
                </Groupe>
            </Section>

            <LanguagePicker visible={langueOuverte} onClose={() => setLangueOuverte(false)} />
        </>
    )
}

const styles = StyleSheet.create({
    premiere: { marginTop: espace.e1 },
    avatar: {
        width: 48, height: 48, borderRadius: 24, backgroundColor: couleurs.avatarFond,
        alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
    },
    initiales: { fontFamily: polices.fort, fontSize: 16, color: couleurs.texte },
})
