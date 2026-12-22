/* Plan familial (g-services\gs-genealogie.html).
   Vue de l'arbre du client, en LECTURE (trees.user_id = utilisateur connecté, RLS).
   Tant que la recherche ancestrale n'est ni signée ni payée : rien d'identifié, état
   « Commence après la signature du devis », cases « À identifier », seul « Vous »
   figure. Arbre / Liste en contrôle segmenté (navigation interne). */

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import * as FileSystem from 'expo-file-system/legacy'
import { Bouton } from '../../components/g/Bouton'
import { Entete } from '../../components/g/Entete'
import { Feuille } from '../../components/g/Feuille'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Segmente } from '../../components/g/Segmente'
import { Statut } from '../../components/g/Badge'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { toast } from '../../lib/feedback'
import { authHeaders } from '../../config/api'
import { supabase } from '../../config/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { aEnMemoire, avecMemoire, cleDuClient, etatMemorise } from '../../lib/memoire'
import { EtatErreur, SqueletteListe } from '../../components/g/Etats'
import { cleDocuments, estADevisSigner, lireDocumentsServeur, type Invoice } from '../../lib/documents-liste'
import { dateLongue } from '../../lib/dates'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

/* expo-sharing est un module NATIF : chargé paresseusement, son absence est tolérée. */
function chargerPartage(): { isAvailableAsync: () => Promise<boolean>; shareAsync: (u: string, o?: object) => Promise<void> } | null {
    try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        return require('expo-sharing')
    } catch {
        return null
    }
}

// Libellés de rôle (non genrés) : miroir de lib/genealogy/requirements (web).
const ROLES: Record<string, string> = {
    father: 'Père', mother: 'Mère',
    paternal_grandfather: 'Grand-père paternel', paternal_grandmother: 'Grand-mère paternelle',
    maternal_grandfather: 'Grand-père maternel', maternal_grandmother: 'Grand-mère maternelle',
}
function roleLabel(role?: string | null): string {
    if (!role) return 'Membre'
    if (ROLES[role]) return ROLES[role]
    if (role.startsWith('trisaieul')) return role.includes('_f') ? 'Arrière-arrière-grand-père' : 'Arrière-arrière-grand-mère'
    if (role.includes('ggf') || (role.includes('gg') && role.includes('f'))) return 'Arrière-grand-père'
    if (role.includes('ggm') || (role.includes('gg') && role.includes('m'))) return 'Arrière-grand-mère'
    if (role.includes('grandfather')) return 'Grand-père'
    if (role.includes('grandmother')) return 'Grand-mère'
    return 'Membre'
}
function niveauDe(role?: string | null): number {
    if (!role) return 5
    if (role === 'self') return 0
    if (role === 'father' || role === 'mother') return 1
    if (role.startsWith('trisaieul')) return 4
    if (role.includes('gg')) return 3
    if (role.includes('grand')) return 2
    return 5
}
const NIVEAUX = ['Vous', 'Vos parents', 'Vos grands-parents', 'Vos arrière-grands-parents', 'Générations ancestrales', 'Autres membres']
/* Cases attendues tant que l'arbre est vide. */
const ATTENDUS: { niveau: number; role: string }[] = [
    { niveau: 1, role: 'father' }, { niveau: 1, role: 'mother' },
    { niveau: 2, role: 'paternal_grandfather' }, { niveau: 2, role: 'paternal_grandmother' },
    { niveau: 2, role: 'maternal_grandfather' }, { niveau: 2, role: 'maternal_grandmother' },
]

interface Personne {
    id: string
    first_name?: string | null
    last_name?: string | null
    relation_role?: string | null
    is_self?: boolean | null
    birth_date?: string | null
    death_date?: string | null
    birth_place?: string | null
    place?: string | null
    notes?: string | null
}
interface Arbre { id: string; name?: string | null }
interface Case { cle: string; titre: string; nom: string | null; personne?: Personne }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function GenealogieScreen({ navigation }: { navigation: any }) {
    const { t } = useLang()
    const { profile } = useAuth()
    const cleArbre = cleDuClient(profile?.id, 'genealogie')
    const memorise = etatMemorise<{ tree: Arbre | null; persons: Personne[] } | null>(cleArbre, null)
    const [arbre, setArbre] = useState<Arbre | null>(memorise?.tree ?? null)
    const [personnes, setPersonnes] = useState<Personne[]>(memorise?.persons ?? [])
    const [docs, setDocs] = useState<Invoice[]>(() => etatMemorise<Invoice[]>(cleDocuments(profile?.id), []))
    const [vue, setVue] = useState<'arbre' | 'liste'>('arbre')
    const [choisie, setChoisie] = useState<Personne | null>(null)
    const [rafraichit, setRafraichit] = useState(false)
    const [telechargement, setTelechargement] = useState(false)
    /* Hors ligne sans rien en mémoire : ni « Pas encore demandé » ni arbre vide inventés, un état d’erreur. */
    const [chargement, setChargement] = useState(() => !aEnMemoire(cleArbre))
    const [erreur, setErreur] = useState(false)

    const charger = useCallback(async () => {
        const { data: { session } } = await supabase.auth.getSession()
        const user = session?.user
        if (!user) { setArbre(null); setPersonnes([]); setChargement(false); return }
        const rArbre = await avecMemoire<{ tree: Arbre | null; persons: Personne[] }>(
            cleArbre,
            async () => {
                const { data: arbres, error: e1 } = await supabase.from('trees').select('id, name').eq('user_id', user.id)
                    .order('updated_at', { ascending: false }).limit(1)
                if (e1) throw new Error(e1.message)
                const a = arbres?.[0]
                if (!a) return { tree: null, persons: [] }
                const { data: ppl, error: e2 } = await supabase.from('persons').select('*').eq('tree_id', a.id)
                if (e2) throw new Error(e2.message)
                return { tree: a as Arbre, persons: Array.isArray(ppl) ? ppl : [] }
            },
            (v) => { setArbre(v.tree); setPersonnes(v.persons) },
        )
        const rDocs = await avecMemoire<Invoice[]>(cleDocuments(profile?.id), lireDocumentsServeur, (l) => setDocs(l), { fraicheurMs: 60_000 })
        setErreur(!rArbre.ok || !rDocs.ok)
        setChargement(false)
    }, [cleArbre, profile?.id])

    useEffect(() => { void charger() }, [charger])

    const devis = docs.find(d => d.type === 'devis' && /ancestr/i.test(`${d.description ?? ''} ${d.invoice_ref}`)) ?? null
    const moi = `${profile?.prenom || ''} ${profile?.nom || ''}`.trim()
    const nomDe = (p: Personne) => `${p.first_name || ''} ${p.last_name || ''}`.trim() || t('Sans nom')

    /* Cases par niveau : les personnes connues, sinon les cases attendues « À identifier ». */
    const niveaux = useMemo(() => {
        const cases: Record<number, Case[]> = {}
        const ajouter = (n: number, c: Case) => { (cases[n] ||= []).push(c) }
        if (personnes.length) {
            for (const p of personnes) ajouter(p.is_self ? 0 : niveauDe(p.relation_role), { cle: p.id, titre: p.is_self ? t('Vous') : t(roleLabel(p.relation_role)), nom: nomDe(p), personne: p })
        } else {
            ajouter(0, { cle: 'moi', titre: t('Vous'), nom: moi || null })
            for (const a of ATTENDUS) ajouter(a.niveau, { cle: a.role, titre: t(roleLabel(a.role)), nom: null })
        }
        return Object.entries(cases).map(([n, c]) => [Number(n), c] as const).sort((a, b) => b[0] - a[0])
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [personnes, moi, t])

    const telecharger = useCallback(async () => {
        if (!arbre || telechargement) return
        setTelechargement(true)
        try {
            const res = await fetch(`${API_BASE}/api/genealogie/dossier-pdf`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                body: JSON.stringify({ tree_id: arbre.id, dossier_type: 'both' }),
            })
            if (!res.ok) {
                /* Détail technique au journal seulement ; à l'écran, une phrase française fixe. */
                if (__DEV__) console.warn('[Genealogie] PDF refusé', res.status)
                toast(t('Téléchargement impossible'), t('Le document n’a pas pu être préparé. Réessayez dans quelques minutes.'))
                return
            }
            const octets = new Uint8Array(await res.arrayBuffer())
            let binaire = ''
            for (let i = 0; i < octets.length; i++) binaire += String.fromCharCode(octets[i])
            const encoder = (globalThis as { btoa?: (s: string) => string }).btoa
            if (!encoder) throw new Error(t('Encodage indisponible sur cet appareil'))
            const chemin = `${FileSystem.cacheDirectory}Plan-de-composition-familiale.pdf`
            await FileSystem.writeAsStringAsync(chemin, encoder(binaire), { encoding: FileSystem.EncodingType.Base64 })
            const partage = chargerPartage()
            if (partage && await partage.isAvailableAsync().catch(() => false)) {
                await partage.shareAsync(chemin, { mimeType: 'application/pdf', dialogTitle: t('Plan de composition familiale') })
            } else {
                toast(t('Document enregistré'), t('Votre plan a été enregistré sur le téléphone.'))
            }
        } catch (e) {
            if (__DEV__) console.warn('[Genealogie] téléchargement', e)
            toast(t('Téléchargement impossible'), t('Vérifiez votre connexion puis réessayez.'))
        } finally {
            setTelechargement(false)
        }
    }, [arbre, telechargement, t])

    const vide = personnes.length === 0
    /* Devis signé mais non payé : « À payer » ; « À signer » seulement tant qu'il n'est pas signé. */
    const aSigner = !!devis && estADevisSigner(devis)
    const regle = !!devis && devis.status === 'paid'
    const etatDevis = !devis ? t('Pas encore demandé') : regle ? t('Réglé') : aSigner ? t('À signer') : t('À payer')
    const ouvrirDevis = devis ? () => navigation.navigate('Invoices', { ouvrir: devis.id }) : undefined

    if (chargement || erreur) {
        return (
            <View style={styles.ecran}>
                <Entete titre={t('Plan familial')} mode="poussee" onRetour={() => navigation.goBack()} />
                {chargement ? <View style={styles.segments}><SqueletteListe n={4} /></View> : (
                    <EtatErreur
                        phrase={t('Le plan familial ne se charge pas pour le moment. Vérifiez votre connexion, puis réessayez.')}
                        onReessayer={() => { setChargement(true); setErreur(false); void charger() }}
                    />
                )}
            </View>
        )
    }

    return (
        <View style={styles.ecran}>
            <Entete titre={t('Plan familial')} mode="poussee" onRetour={() => navigation.goBack()} />
            <ScrollView
                contentContainerStyle={{ paddingBottom: espace.e8 }}
                refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); void charger().finally(() => setRafraichit(false)) }} tintColor={couleurs.action} colors={[couleurs.action]} />}
            >
                <View style={styles.tete}>
                    <Text style={[texte.sous, styles.gris]}>{t('Votre lignée, génération après génération')}</Text>
                    {vide ? <Statut etat="attente" libelle={devis && !aSigner ? t('Commence après le paiement du devis') : t('Commence après la signature du devis')} /> : null}
                </View>

                {vide ? (
                    <Section>
                        <Groupe>
                            <Ligne
                                titre={t('Votre devis')}
                                sous={devis ? `${devis.invoice_ref}, ${t('reçu le')} ${dateLongue(new Date(devis.issued_at), { day: 'numeric', month: 'long' })}` : undefined}
                                valeur={etatDevis}
                                onPress={ouvrirDevis ?? (() => navigation.navigate('RechercheAncestrale'))}
                            />
                        </Groupe>
                        {devis && !regle ? (
                            <View style={styles.actionDevis}>
                                <Bouton libelle={t('Voir mon devis')} onPress={ouvrirDevis ?? (() => {})} plein />
                            </View>
                        ) : null}
                    </Section>
                ) : null}

                <View style={styles.segments}>
                    <Segmente<'arbre' | 'liste'>
                        libelle={t('Affichage')}
                        valeur={vue}
                        onChange={setVue}
                        segments={[{ cle: 'arbre', libelle: t('Arbre') }, { cle: 'liste', libelle: t('Liste') }]}
                    />
                </View>

                {vue === 'arbre' ? (
                    niveaux.map(([n, cases]) => (
                        <View key={n} style={styles.generation}>
                            {/* « Vous » : la case le dit déjà, pas de titre de génération en double. */}
                            {n !== 0 ? <Text style={[texte.sous, styles.gris, styles.generationTitre]} accessibilityRole="header">{t(NIVEAUX[n] ?? NIVEAUX[5])}</Text> : null}
                            <View style={styles.rangee}>
                                {cases.map(c => (
                                    <View key={c.cle} style={[styles.case, !c.nom && styles.caseVide]} accessible accessibilityLabel={`${c.titre}, ${c.nom ?? t('à identifier')}`}>
                                        <Text style={[texte.note, styles.gris]}>{c.titre}</Text>
                                        <Text style={[texte.corpsFort, { color: c.nom ? couleurs.texte : couleurs.texte2 }]} numberOfLines={2}>{c.nom ?? t('À identifier')}</Text>
                                    </View>
                                ))}
                            </View>
                        </View>
                    ))
                ) : (
                    niveaux.slice().reverse().map(([n, cases]) => (
                        <Section key={n} titre={n !== 0 ? t(NIVEAUX[n] ?? NIVEAUX[5]) : undefined}>
                            <Groupe>
                                {cases.map(c => (
                                    <Ligne key={c.cle} type={c.personne ? 'lien' : 'valeur'} titre={c.nom ?? c.titre} sous={c.nom ? c.titre : t('À identifier')} onPress={c.personne ? () => setChoisie(c.personne ?? null) : undefined} />
                                ))}
                            </Groupe>
                        </Section>
                    ))
                )}

                {arbre && !vide ? (
                    <Section>
                        <Groupe><Ligne titre={t('Télécharger le plan')} sous={t('Document PDF')} picto="telecharger" onPress={() => void telecharger()} desactive={telechargement} /></Groupe>
                    </Section>
                ) : null}
            </ScrollView>

            <Feuille visible={!!choisie} onFermer={() => setChoisie(null)} titre={choisie ? nomDe(choisie) : undefined} crans={['moyen']}>
                {choisie ? (
                    <Section>
                        <Groupe>
                            <Ligne type="valeur" titre={t('Lien')} valeur={choisie.is_self ? t('Vous') : t(roleLabel(choisie.relation_role))} />
                            {choisie.birth_date ? <Ligne type="valeur" titre={t('Naissance')} valeur={choisie.birth_date} /> : null}
                            {choisie.birth_place || choisie.place ? <Ligne type="valeur" titre={t('Lieu')} valeur={String(choisie.birth_place || choisie.place)} /> : null}
                            {choisie.death_date ? <Ligne type="valeur" titre={t('Décès')} valeur={choisie.death_date} /> : null}
                        </Groupe>
                        {choisie.notes ? <Text style={[texte.sous, styles.gris, { marginTop: espace.e3 }]}>{choisie.notes}</Text> : null}
                    </Section>
                ) : null}
            </Feuille>
        </View>
    )
}

const styles = StyleSheet.create({
    actionDevis: { marginHorizontal: espace.marge, marginTop: espace.e3 },
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    gris: { color: couleurs.texte2 },
    tete: { paddingHorizontal: espace.gouttiere, gap: espace.e2, alignItems: 'flex-start' },
    segments: { marginHorizontal: espace.marge, marginTop: espace.e4 },
    generation: { marginTop: espace.e5, paddingHorizontal: espace.marge },
    generationTitre: { marginBottom: espace.e2, paddingHorizontal: espace.e1 },
    rangee: { flexDirection: 'row', flexWrap: 'wrap', gap: espace.e2 },
    case: { flexGrow: 1, flexBasis: '45%', minHeight: 72, padding: espace.e3, borderRadius: rayons.tuile, backgroundColor: couleurs.surface, gap: espace.e1, justifyContent: 'center' },
    caseVide: { backgroundColor: 'transparent', borderWidth: 1, borderStyle: 'dashed', borderColor: couleurs.contour },
})
