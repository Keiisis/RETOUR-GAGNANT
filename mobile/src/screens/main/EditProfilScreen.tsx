/* Modifier mon profil (carte-g n° 56, ge-profil.html) : pile Compte, formulaire court (G5).
   Android : dialogue plein écran M3, croix à gauche, « Enregistrer » à droite (inactif tant que
   rien ne change). Champs outlined à libellé visible, aide sous le champ, pavé téléphone pour le
   numéro ; l'e-mail est affiché en lecture seule (il sert à la connexion). Erreur écrite sous
   le champ concerné, seulement après une tentative. Enregistrement : updateProfile (inchangé). */
import React, { useState } from 'react'
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Bouton } from '../../components/g/Bouton'
import { Champ } from '../../components/g/Champ'
import { Entete } from '../../components/g/Entete'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { couleurs, espace, polices, texte } from '../../config/theme'
import { toast } from '../../lib/feedback'
import type { RootStackParamList } from '../../navigation/AppNavigator'

type Nav = NativeStackNavigationProp<RootStackParamList, 'EditProfil'>

export default function EditProfilScreen({ navigation }: { navigation: Nav }) {
    const { profile, updateProfile } = useAuth()
    const { t } = useLang()
    const [prenom, setPrenom] = useState(profile?.prenom || '')
    const [nom, setNom] = useState(profile?.nom || '')
    const [phone, setPhone] = useState(profile?.phone || '')
    const [ville, setVille] = useState(profile?.ville || '')
    const [envoi, setEnvoi] = useState(false)
    const [tentative, setTentative] = useState(false)

    const change = prenom !== (profile?.prenom || '') || nom !== (profile?.nom || '') || phone !== (profile?.phone || '') || ville !== (profile?.ville || '')
    const erreurPrenom = tentative && !prenom.trim() ? t('Le prénom est obligatoire.') : undefined
    const erreurNom = tentative && !nom.trim() ? t('Le nom est obligatoire.') : undefined
    const initiales = `${prenom.trim().charAt(0)}${nom.trim().charAt(0)}`.toLocaleUpperCase('fr') || '?'

    const enregistrer = async () => {
        setTentative(true)
        if (!prenom.trim() || !nom.trim()) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {})
            return
        }
        setEnvoi(true)
        const { error } = await updateProfile({ prenom: prenom.trim(), nom: nom.trim(), phone: phone.trim() || undefined, ville: ville.trim() || undefined })
        setEnvoi(false)
        if (error) {
            if (__DEV__) console.warn('[EditProfil]', error.message)
            toast(t('Enregistrement impossible'), t('Vos modifications n’ont pas pu être enregistrées. Vérifiez votre connexion puis réessayez.'))
            return
        }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
        toast(t('Profil mis à jour'), undefined, 'success')
        navigation.goBack()
    }

    return (
        <KeyboardAvoidingView style={styles.ecran} behavior="padding">
            <Entete
                mode="plein"
                titre={t('Profil')}
                onRetour={navigation.goBack}
                actions={
                    <Bouton
                        libelle={t('Enregistrer')}
                        variante="texte"
                        desactive={!change}
                        chargement={envoi}
                        onPress={() => void enregistrer()}
                        accessibilityLabel={t('Enregistrer le profil')}
                    />
                }
            />
            <ScrollView contentContainerStyle={{ paddingBottom: espace.e10 }} keyboardShouldPersistTaps="handled">
                <View style={styles.tete}>
                    <View style={styles.avatar}><Text style={styles.initiales} allowFontScaling={false}>{initiales}</Text></View>
                    <Text style={[texte.titreFort, styles.encre]}>{[prenom, nom].filter(Boolean).join(' ') || t('Profil')}</Text>
                </View>
                <Section titre={t('Informations personnelles')}>
                    <View style={styles.champs}>
                        <Champ libelle={t('Prénom')} value={prenom} onChangeText={setPrenom} autoComplete="given-name" textContentType="givenName" erreur={erreurPrenom} />
                        <Champ libelle={t('Nom')} value={nom} onChangeText={setNom} autoComplete="family-name" textContentType="familyName" erreur={erreurNom} />
                        <Champ libelle={t('Téléphone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" aide={t('Format international recommandé.')} />
                        <Champ libelle={t('Ville de résidence')} value={ville} onChangeText={setVille} placeholder={t('Ville où vous résidez actuellement')} autoComplete="postal-address-locality" />
                    </View>
                </Section>
                {/* Aucune voie sûre pour ajouter ou changer l'e-mail depuis l'app (aucune route du site,
                    confirmation Supabase non vérifiée) : l'agence s'en charge. */}
                <Section
                    titre={t('Connexion')}
                    pied={profile?.email
                        ? t('L’e-mail sert à vous connecter. Pour le changer, contactez l’agence.')
                        : t('Contactez l’agence pour ajouter un e-mail.')}
                >
                    <Groupe>
                        <Ligne type="valeur" titre={t('E-mail')} valeur={profile?.email || t('Aucun')} />
                    </Groupe>
                </Section>
            </ScrollView>
        </KeyboardAvoidingView>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    encre: { color: couleurs.texte },
    tete: { alignItems: 'center', gap: espace.e3, paddingTop: espace.e2 },
    avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: couleurs.avatarFond, alignItems: 'center', justifyContent: 'center' },
    initiales: { fontFamily: polices.fort, fontSize: 24, color: couleurs.texte },
    champs: { gap: espace.e5, paddingTop: espace.e2 },
})
