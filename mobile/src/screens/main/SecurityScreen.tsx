/* Connexion et sécurité (carte-g n° 57, ge-securite.html) : pile Compte, réglages groupés.
   Une ligne par réglage, état à droite, explication en pied de section ; aucune action verte :
   chaque ligne ouvre sa tâche (mot de passe, double authentification et suppression en feuille).
   · Verrou biométrique : ligne-interrupteur éteinte d'office ; l'activer exige une reconnaissance
     réussie (lib/biometrie, expo-local-authentication).
   · Double authentification : /api/client/2fa/status|setup|verify|disable (preuve 2FA gardée).
   · Suppression du compte : code à 6 chiffres reçu par e-mail (/api/mobile/account/delete/request
     puis /delete), bouton destructeur en rouge texte, sortie sûre juste dessous.
   Retirés : « chiffrement de niveau bancaire », « AES-256 », sur-titres (affirmations non vérifiées). */
import React, { useCallback, useEffect, useState } from 'react'
import { Image, Linking, ScrollView, StyleSheet, Text, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Bouton } from '../../components/g/Bouton'
import { Champ } from '../../components/g/Champ'
import { Entete } from '../../components/g/Entete'
import { Feuille } from '../../components/g/Feuille'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Picto } from '../../components/g/Picto'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { authHeaders } from '../../config/api'
import { supabase } from '../../config/supabase'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { biometrieDisponible, ecrireVerrou, reconnaitre, verrouActif } from '../../lib/biometrie'
import { toast } from '../../lib/feedback'
import { fetchWithTimeout, phraseRefus } from '../../lib/fetch'
import { aEnMemoire, avecMemoire, cleDuClient, etatMemorise } from '../../lib/memoire'
import { garderPreuve2FA } from '../../lib/preuve-2fa'
import type { RootStackParamList } from '../../navigation/AppNavigator'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

type Nav = NativeStackNavigationProp<RootStackParamList, 'Security'>
type Feuilles = null | 'motdepasse' | '2fa' | 'suppression'

/* Politique forte, identique au site et à l'inscription. */
const REGLES: { libelle: string; test: (p: string) => boolean }[] = [
    { libelle: 'Au moins 12 caractères', test: p => p.length >= 12 },
    { libelle: 'Une majuscule', test: p => /[A-Z]/.test(p) },
    { libelle: 'Deux chiffres', test: p => (p.match(/\d/g) || []).length >= 2 },
    { libelle: 'Un caractère spécial', test: p => /[^A-Za-z0-9]/.test(p) },
]
const seulementChiffres = (v: string) => v.replace(/\D/g, '').slice(0, 6)

export default function SecurityScreen({ navigation }: { navigation: Nav }) {
    const { t } = useLang()
    const { profile, signOut } = useAuth()
    const [feuille, setFeuille] = useState<Feuilles>(null)

    /* ── Verrou biométrique ── */
    const [verrou, setVerrou] = useState(verrouActif)
    const [biometrie, setBiometrie] = useState<boolean | null>(null)
    useEffect(() => { void biometrieDisponible().then(setBiometrie) }, [])
    const basculerVerrou = async () => {
        if (verrou) { ecrireVerrou(false); setVerrou(false); return }
        if (!biometrie) { toast(t('Indisponible'), t('Enregistrez une empreinte ou un visage dans les réglages du téléphone.')); return }
        if (await reconnaitre(t('Confirmez pour activer le verrou'), t('Annuler'))) {
            ecrireVerrou(true)
            setVerrou(true)
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
        }
    }

    /* ── Double authentification ── */
    /* État 2FA du compte : clé du compte, jamais partagée avec le compte suivant. */
    const cle2fa = cleDuClient(profile?.id, 'securite-2fa')
    const [deuxFa, setDeuxFa] = useState(() => etatMemorise<boolean>(cle2fa, false))
    const [deuxFaConnu, setDeuxFaConnu] = useState(() => aEnMemoire(cle2fa))
    const [activation, setActivation] = useState<{ qr: string; secret: string } | null>(null)
    const [code2fa, setCode2fa] = useState('')
    const [erreur2fa, setErreur2fa] = useState<string | null>(null)
    const [occupe2fa, setOccupe2fa] = useState(false)

    useEffect(() => {
        /* 401 / 500 : ne pas afficher « désactivée » pour un compte qui l'a peut-être activée. */
        void avecMemoire<boolean>(cle2fa, async () => {
            const res = await fetchWithTimeout(`${API_BASE}/api/client/2fa/status`, { headers: { ...(await authHeaders()) }, timeoutMs: 10000 })
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const json = await res.json().catch(() => ({}))
            return !!json?.enabled
        }, v => { setDeuxFa(v); setDeuxFaConnu(true) })
    }, [cle2fa])

    const ouvrir2fa = async () => {
        setCode2fa(''); setErreur2fa(null); setActivation(null)
        setFeuille('2fa')
        if (deuxFa) return
        setOccupe2fa(true)
        try {
            /* Preuve 2FA jointe : sur un compte déjà protégé, le serveur l'exige. */
            const res = await fetchWithTimeout(`${API_BASE}/api/client/2fa/setup`, { method: 'POST', headers: { ...(await authHeaders()) }, timeoutMs: 15000 })
            const json = await res.json().catch(() => ({}))
            if (!res.ok || !json.secret) {
                if (__DEV__) console.warn('[2FA] setup', res.status, json?.error)
                setErreur2fa(t(phraseRefus(res.status === 403 ? 0 : res.status, json?.code) ?? 'L’activation ne démarre pas. Réessayez.'))
                return
            }
            setActivation({ qr: String(json.qrCode || ''), secret: String(json.secret) })
        } catch { setErreur2fa(t('Vérifiez votre connexion et réessayez.')) } finally { setOccupe2fa(false) }
    }

    const lienAuthentification = activation
        ? `otpauth://totp/${encodeURIComponent(`Retour Gagnant Bénin:${profile?.email ?? ''}`)}?secret=${activation.secret}&issuer=${encodeURIComponent('Retour Gagnant Bénin')}`
        : ''
    const ouvrirAppAuthentification = () => {
        Linking.openURL(lienAuthentification).catch(() => toast(t('Aucune app d’authentification'), t('Installez-en une, ou scannez le code depuis un autre appareil.')))
    }

    /* /api/client/2fa/verify|disable : 400 et 401 = code refusé (le serveur rend 401 « Code incorrect »). */
    const phraseCode = (statut: number, json: { error?: string; code?: string }) => {
        if (__DEV__) console.warn('[2FA] code', statut, json?.error)
        if ((statut === 400 || statut === 401) && !json?.code) return t('Code incorrect')
        return t(phraseRefus(statut === 403 ? 0 : statut, json?.code) ?? 'La vérification n’a pas abouti. Réessayez.')
    }

    const valider2fa = async () => {
        if (!/^\d{6}$/.test(code2fa)) { setErreur2fa(t('Entrez le code à 6 chiffres.')); return }
        setOccupe2fa(true); setErreur2fa(null)
        try {
            if (deuxFa) {
                const res = await fetchWithTimeout(`${API_BASE}/api/client/2fa/disable`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeaders()) }, timeoutMs: 15000, body: JSON.stringify({ code: code2fa }),
                })
                const json = await res.json().catch(() => ({}))
                if (!res.ok) { setErreur2fa(phraseCode(res.status, json)); return }
                setDeuxFa(false)
                toast(t('Double authentification désactivée'), undefined, 'success')
            } else {
                const { data: { session } } = await supabase.auth.getSession()
                const res = await fetchWithTimeout(`${API_BASE}/api/client/2fa/verify`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, timeoutMs: 15000,
                    body: JSON.stringify({ code: code2fa, action: 'setup' }),
                })
                const json = await res.json().catch(() => ({}))
                if (!res.ok) { setErreur2fa(phraseCode(res.status, json)); return }
                /* La 2FA s'applique dès maintenant côté serveur : on garde la preuve rendue. */
                if (typeof json.preuve === 'string' && session?.user?.id) await garderPreuve2FA(session.user.id, json.preuve)
                setDeuxFa(true)
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
                toast(t('Double authentification activée'), t('La double authentification est maintenant active sur votre compte.'), 'success')
            }
            setFeuille(null)
        } catch { setErreur2fa(t('Vérifiez votre connexion et réessayez.')) } finally { setOccupe2fa(false) }
    }

    /* ── Mot de passe ── */
    const [mdp, setMdp] = useState('')
    const [mdp2, setMdp2] = useState('')
    const [voirMdp, setVoirMdp] = useState(false)
    const [occupeMdp, setOccupeMdp] = useState(false)
    const mdpFort = REGLES.every(r => r.test(mdp))
    const changerMdp = async () => {
        setOccupeMdp(true)
        const { error } = await supabase.auth.updateUser({ password: mdp })
        setOccupeMdp(false)
        if (error) {
            if (__DEV__) console.warn('[Security] mot de passe', error.message)
            toast(t('Modification impossible'), t('Le mot de passe n’a pas pu être changé. Vérifiez votre connexion puis réessayez.'))
            return
        }
        setFeuille(null); setMdp(''); setMdp2('')
        toast(t('Mot de passe modifié'), t('Votre mot de passe a été mis à jour.'), 'success')
    }

    /* ── Suppression du compte ── */
    const [etapeSuppr, setEtapeSuppr] = useState<'avertir' | 'code'>('avertir')
    const [codeSuppr, setCodeSuppr] = useState('')
    const [erreurSuppr, setErreurSuppr] = useState<string | null>(null)
    const [occupeSuppr, setOccupeSuppr] = useState(false)
    const [emailMasque, setEmailMasque] = useState('')
    const ouvrirSuppression = () => {
        setEtapeSuppr('avertir'); setCodeSuppr(''); setErreurSuppr(null)
        setFeuille('suppression')
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {})
    }
    const demanderCode = useCallback(async () => {
        setOccupeSuppr(true); setErreurSuppr(null)
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/account/delete/request`, { method: 'POST', headers: { ...(await authHeaders()) }, timeoutMs: 15000 })
            const json = await res.json().catch(() => ({}))
            if (!res.ok) {
                if (__DEV__) console.warn('[Suppression] code', res.status, json?.error)
                /* 400 = compte sans adresse e-mail (le code part par e-mail). */
                setErreurSuppr(t(res.status === 400
                    ? 'Votre compte n’a pas d’adresse e-mail pour recevoir le code. Écrivez à l’équipe.'
                    : phraseRefus(res.status === 403 ? 0 : res.status, json?.code) ?? 'Envoi impossible. Réessayez dans quelques minutes.'))
                return
            }
            setEmailMasque(String(json.email || ''))
            setCodeSuppr('')
            setEtapeSuppr('code')
        } catch { setErreurSuppr(t('Vérifiez votre connexion et réessayez.')) } finally { setOccupeSuppr(false) }
    }, [t])
    const supprimer = async () => {
        if (!/^\d{6}$/.test(codeSuppr)) { setErreurSuppr(t('Saisissez les 6 chiffres reçus par e-mail.')); return }
        setOccupeSuppr(true); setErreurSuppr(null)
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/account/delete`, {
                method: 'POST', headers: { ...(await authHeaders()), 'Content-Type': 'application/json' }, timeoutMs: 20000, body: JSON.stringify({ code: codeSuppr }),
            })
            const json = await res.json().catch(() => ({}))
            if (!res.ok) {
                if (__DEV__) console.warn('[Suppression] compte', res.status, json?.error)
                /* 400 = code absent, expiré ou faux ; 429 = trop d'essais sur ce code. */
                setErreurSuppr(t(res.status === 400
                    ? 'Code incorrect ou expiré. Demandez-en un nouveau.'
                    : res.status === 429
                        ? 'Trop d’essais. Demandez un nouveau code.'
                        : phraseRefus(res.status === 403 ? 0 : res.status, json?.code) ?? 'Suppression impossible. Réessayez dans quelques minutes.'))
                return
            }
            setFeuille(null)
            toast(t('Compte supprimé'), t('Vos données ont été effacées.'), 'success')
            /* signOut vide aussi la base locale et ramène à l'ouverture : fin normale du parcours. */
            await signOut()
        } catch { setErreurSuppr(t('Vérifiez votre connexion et réessayez.')) } finally { setOccupeSuppr(false) }
    }

    return (
        <View style={styles.ecran}>
            <Entete mode="poussee" titre={t('Connexion et sécurité')} onRetour={navigation.goBack} />
            <ScrollView contentContainerStyle={{ paddingBottom: espace.e10 }}>
                <Section pied={biometrie === false ? t('Aucune empreinte ni aucun visage enregistré sur ce téléphone.') : t('L’application se verrouille au lancement et après une minute en arrière-plan.')}>
                    <Groupe>
                        <Ligne titre={t('Changer le mot de passe')} picto="cle" onPress={() => { setMdp(''); setMdp2(''); setFeuille('motdepasse') }} />
                        <Ligne
                            type="interrupteur"
                            picto="portable"
                            titre={t('Déverrouiller avec l’empreinte ou le visage')}
                            coche={verrou}
                            desactive={biometrie === false && !verrou}
                            onPress={() => void basculerVerrou()}
                        />
                    </Groupe>
                </Section>
                <Section pied={deuxFa
                    ? t('Un code de votre app d’authentification (Google Authenticator, Authy…) est demandé en plus du mot de passe.')
                    : t('Ajoutez un code de votre app d’authentification à chaque connexion.')}
                >
                    <Groupe>
                        <Ligne titre={t('Double authentification')} picto="cadenas" valeur={deuxFaConnu ? (deuxFa ? t('Activée') : t('Désactivée')) : undefined} onPress={() => void ouvrir2fa()} />
                    </Groupe>
                </Section>
                <Section pied={t('La suppression efface votre compte et vos données. Elle est définitive.')}>
                    <Groupe>
                        <Ligne titre={t('Supprimer mon compte')} picto="effacer" danger onPress={ouvrirSuppression} />
                    </Groupe>
                </Section>
            </ScrollView>

            <Feuille
                visible={feuille === 'motdepasse'}
                onFermer={() => setFeuille(null)}
                titre={t('Changer le mot de passe')}
                crans={['large']}
                fermable={!occupeMdp}
                pied={
                    <Bouton
                        libelle={t('Enregistrer le mot de passe')}
                        chargement={occupeMdp}
                        desactive={!mdpFort || mdp !== mdp2}
                        raison={!mdpFort ? t('Le mot de passe ne remplit pas encore les critères.') : t('Les deux mots de passe doivent être identiques.')}
                        onPress={() => void changerMdp()}
                        plein
                    />
                }
            >
                <View style={styles.champs}>
                    <Champ libelle={t('Nouveau mot de passe')} value={mdp} onChangeText={setMdp} secureTextEntry={!voirMdp} autoComplete="new-password" textContentType="newPassword" autoCapitalize="none" />
                    <Champ libelle={t('Confirmer le mot de passe')} value={mdp2} onChangeText={setMdp2} secureTextEntry={!voirMdp} autoComplete="new-password" autoCapitalize="none"
                        erreur={mdp2 && mdp2 !== mdp ? t('Les deux mots de passe ne correspondent pas.') : undefined} />
                    <Bouton libelle={voirMdp ? t('Masquer les mots de passe') : t('Afficher les mots de passe')} picto={voirMdp ? 'oeil-barre' : 'oeil'} variante="texte" onPress={() => setVoirMdp(v => !v)} />
                    <View style={styles.regles}>
                        {REGLES.map(r => {
                            const ok = r.test(mdp)
                            return (
                                <View key={r.libelle} style={styles.regle} accessible accessibilityLabel={`${t(r.libelle)}, ${ok ? t('respecté') : t('à remplir')}`}>
                                    <Picto name={ok ? 'coche' : 'cercle'} size={18} color={ok ? couleurs.actionTexte : couleurs.texte2} strokeWidth={ok ? 2.2 : 1.75} />
                                    <Text style={[texte.sous, { color: ok ? couleurs.texte : couleurs.texte2 }]}>{t(r.libelle)}</Text>
                                </View>
                            )
                        })}
                    </View>
                </View>
            </Feuille>

            <Feuille
                visible={feuille === '2fa'}
                onFermer={() => setFeuille(null)}
                titre={deuxFa ? t('Double authentification') : t('Activer la double authentification')}
                crans={['large']}
                fermable={!occupe2fa}
                pied={(deuxFa || activation) ? (
                    <Bouton
                        libelle={deuxFa ? t('Désactiver la double authentification') : t('Activer la double authentification')}
                        variante={deuxFa ? 'neutre' : 'action'}
                        chargement={occupe2fa}
                        desactive={code2fa.length !== 6}
                        raison={t('Saisissez les 6 chiffres de votre app d’authentification.')}
                        onPress={() => void valider2fa()}
                        plein
                    />
                ) : undefined}
            >
                {deuxFa ? (
                    <View style={styles.champs}>
                        <Text style={[texte.corps, styles.encre]}>{t('Pour désactiver la double authentification, confirmez avec un code de votre app d’authentification.')}</Text>
                        <Champ libelle={t('Code à 6 chiffres')} value={code2fa} onChangeText={v => setCode2fa(seulementChiffres(v))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6} erreur={erreur2fa ?? undefined} />
                    </View>
                ) : activation ? (
                    <View style={styles.champs}>
                        <Text style={[texte.corpsFort, styles.encre]}>{t('1. Ajoutez votre compte')}</Text>
                        <Bouton libelle={t('Ouvrir l’app d’authentification')} variante="tonal" picto="sortie" onPress={ouvrirAppAuthentification} />
                        <Text style={[texte.sous, styles.gris]}>{t('L’app d’authentification est sur un autre appareil ? Scannez ce code avec lui.')}</Text>
                        {activation.qr ? (
                            <View style={styles.qr}><Image source={{ uri: activation.qr }} style={styles.qrImage} resizeMode="contain" accessibilityLabel={t('Code QR de la double authentification')} /></View>
                        ) : null}
                        <Bouton libelle={t('Copier la clé')} variante="texte" onPress={() => { void Clipboard.setStringAsync(activation.secret).then(() => toast(t('Clé copiée'), undefined, 'success')) }} />
                        <Text style={[texte.corpsFort, styles.encre]}>{t('2. Entrez le code à 6 chiffres pour confirmer.')}</Text>
                        <Champ libelle={t('Code à 6 chiffres')} value={code2fa} onChangeText={v => setCode2fa(seulementChiffres(v))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6} erreur={erreur2fa ?? undefined} />
                    </View>
                ) : (
                    <Text style={[texte.corps, erreur2fa ? styles.erreur : styles.gris, styles.attente]}>{erreur2fa ?? t('Préparation de l’activation…')}</Text>
                )}
            </Feuille>

            <Feuille
                visible={feuille === 'suppression'}
                onFermer={() => setFeuille(null)}
                titre={t('Supprimer mon compte')}
                crans={['large']}
                fermable={!occupeSuppr}
                pied={
                    <View style={styles.piedSuppr}>
                        {etapeSuppr === 'avertir' ? (
                            <Bouton libelle={t('Recevoir le code')} variante="neutre" chargement={occupeSuppr} onPress={() => void demanderCode()} plein />
                        ) : (
                            <Bouton libelle={t('Supprimer définitivement')} variante="neutre" chargement={occupeSuppr} desactive={codeSuppr.length !== 6} raison={t('Saisissez les 6 chiffres reçus par e-mail.')} onPress={() => void supprimer()} plein />
                        )}
                        <Bouton libelle={t('Non, garder mon compte')} variante="texte" onPress={() => setFeuille(null)} />
                    </View>
                }
            >
                <View style={styles.champs}>
                    <Text style={[texte.corps, styles.encre]}>{t('Cette action est définitive. Votre compte, vos dossiers, vos documents et votre historique seront effacés ou anonymisés, et vous ne pourrez plus vous connecter.')}</Text>
                    {etapeSuppr === 'avertir' ? (
                        <Text style={[texte.sous, styles.gris]}>{t('Pour confirmer que c’est bien vous, nous enverrons un code à 6 chiffres à l’adresse e-mail de votre compte.')}</Text>
                    ) : (
                        <>
                            <Text style={[texte.sous, styles.gris]}>{emailMasque ? t('Code envoyé à {e}. Il expire dans 10 minutes.', { e: emailMasque }) : t('Code envoyé à l’adresse e-mail de votre compte. Il expire dans 10 minutes.')}</Text>
                            <Champ libelle={t('Code reçu par e-mail')} value={codeSuppr} onChangeText={v => setCodeSuppr(seulementChiffres(v))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6} />
                            <Bouton libelle={t('Renvoyer un code')} variante="texte" desactive={occupeSuppr} onPress={() => void demanderCode()} />
                        </>
                    )}
                    {erreurSuppr ? <Text style={[texte.sous, styles.erreur]} accessibilityLiveRegion="polite">{erreurSuppr}</Text> : null}
                </View>
            </Feuille>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    erreur: { color: couleurs.erreurTexte },
    champs: { gap: espace.e4, paddingTop: espace.e2 },
    regles: { gap: espace.e2 },
    regle: { flexDirection: 'row', alignItems: 'center', gap: espace.e2 },
    qr: { alignSelf: 'center', padding: espace.e3, backgroundColor: couleurs.surface, borderRadius: rayons.tuile, borderWidth: 1, borderColor: couleurs.filet },
    qrImage: { width: 180, height: 180 },
    attente: { paddingVertical: espace.e6 },
    piedSuppr: { gap: espace.e1 },
})
