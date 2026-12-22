/* Créer un compte (carte-g n° 4, ge-inscription.html) : panneau au cran grand posé sur l'ouverture.
   Champs outlined à libellé visible, sans indice fictif, reconnus par le trousseau (givenName,
   familyName, username, telephoneNumber, newPassword). Critères du mot de passe cochés en direct
   (coche + texte, anneau sinon). Consentement : ligne-interrupteur éteinte d'office + ligne séparée
   « Lire les conditions ». « Créer mon compte » inactif tant que l'étape n'est pas complète, raison
   écrite dessous. Logique inchangée : POST /api/client/register (revalidé serveur), puis code. */
import React, { useState } from 'react'
import { KeyboardAvoidingView, Linking, StyleSheet, Text, View } from 'react-native'
import { Bouton, BoutonRond } from '../../components/g/Bouton'
import { Champ } from '../../components/g/Champ'
import { Groupe, Ligne } from '../../components/g/Liste'
import { FondOuverture } from '../../components/g/Ouverture'
import { Picto } from '../../components/g/Picto'
import { useLang } from '../../contexts/LangContext'
import { couleurs, espace, texte } from '../../config/theme'
import { toast } from '../../lib/feedback'
import { fetchWithTimeout } from '../../lib/fetch'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'
// Pages légales publiques : toujours le site en ligne, quel que soit l'API visée.
const SITE = 'https://www.retourgagnantbenin.bj'

// Règles de mot de passe fort : IDENTIQUES au web (frontend/app/api/client/register).
const CRITERES: { libelle: string; test: (p: string) => boolean }[] = [
    { libelle: '12 caractères minimum', test: p => p.length >= 12 },
    { libelle: '1 lettre majuscule', test: p => /[A-Z]/.test(p) },
    { libelle: '2 chiffres minimum', test: p => (p.match(/\d/g) || []).length >= 2 },
    { libelle: '1 caractère spécial', test: p => !/^[A-Za-z0-9]*$/.test(p) },
]

interface Props { navigation: { goBack: () => void; navigate: (r: 'ConfirmEmail' | 'Login', p?: { email: string }) => void } }

export default function RegisterScreen({ navigation }: Props) {
    const { t } = useLang()
    const [prenom, setPrenom] = useState('')
    const [nom, setNom] = useState('')
    const [email, setEmail] = useState('')
    const [phone, setPhone] = useState('')
    const [password, setPassword] = useState('')
    const [voir, setVoir] = useState(false)
    const [accepte, setAccepte] = useState(false)
    const [envoi, setEnvoi] = useState(false)

    const fort = CRITERES.every(c => c.test(password))
    const identite = !!(prenom.trim() && nom.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
    const complet = identite && fort && accepte
    const raison = !identite ? t('Renseignez votre prénom, votre nom et votre adresse e-mail.')
        : !fort && !accepte ? t('Complétez le mot de passe et acceptez les conditions.')
            : !fort ? t('Complétez le mot de passe.') : t('Acceptez les conditions.')

    const creer = async () => {
        setEnvoi(true)
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/client/register`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, timeoutMs: 20000,
                body: JSON.stringify({ email: email.trim().toLowerCase(), password, nom: nom.trim(), prenom: prenom.trim(), phone: phone.trim() }),
            })
            const json = await res.json().catch(() => ({}))
            if (!res.ok) {
                /* Message serveur jamais affiché tel quel (texte Supabase en anglais en 500) : phrase fixe par statut. */
                if (__DEV__) console.warn('[Register]', res.status, json.error)
                toast(t('Inscription impossible'), t(
                    res.status === 409 ? 'Un compte existe déjà avec cette adresse. Connectez-vous.'
                        : res.status === 400 ? 'Vérifiez votre adresse e-mail et votre mot de passe.'
                            : res.status === 429 ? 'Trop d’essais. Réessayez dans quelques minutes.'
                                : 'Réessayez dans un instant.'))
                return
            }
            /* Le serveur dit si l'e-mail est réellement parti : on ne promet pas un code qui n'arrivera pas. */
            if (json.emailSent === false) {
                toast(t('Compte créé, e-mail non parti'), t('Votre compte existe, mais l’envoi du code a échoué. Touchez « Renvoyer le code » sur l’écran suivant.'), 'warning')
            }
            navigation.navigate('ConfirmEmail', { email: email.trim().toLowerCase() })
        } catch {
            toast(t('Erreur réseau'), t('Vérifiez votre connexion et réessayez.'))
        } finally { setEnvoi(false) }
    }

    return (
        <KeyboardAvoidingView behavior="padding" style={styles.ecran}>
            <FondOuverture haut={0.18}>
                <View style={styles.tete}>
                    <Text style={[texte.titreFort, styles.encre, styles.flex]} accessibilityRole="header">{t('Créer un compte')}</Text>
                    <BoutonRond picto="croix" libelle={t('Annuler')} onPress={navigation.goBack} />
                </View>
                <View style={styles.champs}>
                    <Champ libelle={t('Prénom')} value={prenom} onChangeText={setPrenom} autoComplete="given-name" textContentType="givenName" />
                    <Champ libelle={t('Nom')} value={nom} onChangeText={setNom} autoComplete="family-name" textContentType="familyName" />
                    <Champ libelle={t('Adresse e-mail')} value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="username" autoCapitalize="none" autoCorrect={false} />
                    <Champ libelle={t('Téléphone (WhatsApp), facultatif')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" />
                    <Champ
                        libelle={t('Mot de passe')} value={password} onChangeText={setPassword}
                        secureTextEntry={!voir} autoCapitalize="none" autoComplete="new-password" textContentType="newPassword"
                        fin={<BoutonRond picto={voir ? 'oeil-barre' : 'oeil'} libelle={voir ? t('Masquer le mot de passe') : t('Afficher le mot de passe')} onPress={() => setVoir(v => !v)} couleur={couleurs.texte2} />}
                    />
                    <View style={styles.criteres}>
                        {CRITERES.map(c => {
                            const ok = c.test(password)
                            return (
                                <View key={c.libelle} style={styles.critere} accessible accessibilityLabel={`${t(c.libelle)}, ${ok ? t('respecté') : t('à remplir')}`}>
                                    <Picto name={ok ? 'coche' : 'cercle'} size={18} color={ok ? couleurs.actionTexte : couleurs.texte2} strokeWidth={ok ? 2.2 : 1.75} />
                                    <Text style={[texte.sous, { color: ok ? couleurs.actionTexte : couleurs.texte2 }]}>{t(c.libelle)}</Text>
                                </View>
                            )
                        })}
                    </View>
                </View>
                <Groupe style={styles.groupe}>
                    <Ligne type="interrupteur" titre={t('J’accepte les conditions')} sous={t('Conditions générales d’utilisation et politique de confidentialité')} coche={accepte} onPress={() => setAccepte(a => !a)} />
                    <Ligne titre={t('Lire les conditions')} picto="sortie" onPress={() => { Linking.openURL(`${SITE}/conditions-generales`).catch(() => {}) }} />
                </Groupe>
                <Bouton libelle={t('Créer mon compte')} plein chargement={envoi} desactive={!complet} raison={raison} onPress={() => void creer()} />
                <View style={styles.liens}>
                    <Text style={[texte.sous, styles.gris]}>{t('Déjà membre ?')}</Text>
                    <Bouton libelle={t('Se connecter')} variante="texte" onPress={() => navigation.navigate('Login')} />
                </View>
            </FondOuverture>
        </KeyboardAvoidingView>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.encre },
    flex: { flex: 1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    tete: { flexDirection: 'row', alignItems: 'center', marginRight: -espace.e3 },
    champs: { gap: espace.e4, marginTop: espace.e2 },
    criteres: { gap: espace.e2, paddingHorizontal: espace.e1 },
    critere: { flexDirection: 'row', alignItems: 'center', gap: espace.e2 },
    groupe: { backgroundColor: couleurs.surfaceVariante, marginTop: espace.e2 },
    liens: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espace.e1 },
})
