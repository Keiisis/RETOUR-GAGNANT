/* Recherche : catalogue des services par familles (route `Services`, onglet Recherche).
   Maquette : g\g-recherche.html (version Android M3). Grand titre, champ de
   recherche, familles en bandes photo, une ligne par service.
   PRIX (décision de Kevin) : lus en base (colonne `price_display`) par GET /api/services
   (repli : Supabase anon si l'API ne répond pas), jamais écrits dans le code. Ordre : lecture serveur, puis dernier catalogue en mémoire / base
   locale, sinon rien d'affiché (la fiche du service dit « Prix indisponible »). */

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Image, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { supabase } from '../../config/supabase'
import { fetchWithTimeout } from '../../lib/fetch'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { lireServices, enregistrerServices } from '../../lib/db/depots'
import { aEnMemoire, ecrireMemoire, etatMemorise } from '../../lib/memoire'
import { ActionsRacine } from '../../components/g/ActionsRacine'
import { Champ } from '../../components/g/Champ'
import { Entete } from '../../components/g/Entete'
import { EtatErreur, EtatVide, SqueletteListe } from '../../components/g/Etats'
import { Groupe, Ligne, Section } from '../../components/g/Liste'

interface ServiceCatalogue { id: string; title: string; subtitle: string; prix: string | null }

type Famille = 'etat-civil' | 'installation' | 'entreprise' | 'racines'
const ORDRE: Famille[] = ['etat-civil', 'installation', 'entreprise', 'racines']
const LIBELLE: Record<Famille, string> = {
    'etat-civil': 'État civil et nationalité',
    installation: 'Installation et logement',
    entreprise: 'Entreprise et investissement',
    racines: 'Racines et culture',
}
const COUVERTURE: Record<Famille, number> = {
    'etat-civil': require('../../../assets/images/famille-etat-civil.webp'),
    installation: require('../../../assets/images/famille-immobilier.webp'),
    entreprise: require('../../../assets/images/famille-entreprise.webp'),
    racines: require('../../../assets/images/famille-racines.webp'),
}
const FAMILLE_DE: Record<string, Famille> = {
    'nationalite-vip': 'etat-civil', passeport: 'etat-civil',
    logement: 'installation', sejours: 'installation', construction: 'installation', 'permis-conduire': 'installation', autres: 'installation',
    business: 'entreprise', investissement: 'entreprise',
    culture: 'racines', 'recherche-ancestrale': 'racines', 'consultation-fa-racines': 'racines', 'langues-racines': 'racines',
    'recap-myafroorigins': 'etat-civil',
}

/* Écran dédié de chaque service ; un slug inconnu ouvre la fiche de repli. */
type Aller = { navigate: (ecran: string, params?: object) => void }
const ECRAN: Record<string, (n: Aller) => void> = {
    'consultation-fa-racines': n => n.navigate('Fa'),
    'permis-conduire': n => n.navigate('Permis'),
    logement: n => n.navigate('Logement'),
    sejours: n => n.navigate('Sejours'),
    business: n => n.navigate('Business'),
    investissement: n => n.navigate('Investissement'),
    culture: n => n.navigate('Culture'),
    passeport: n => n.navigate('Passeport'),
    construction: n => n.navigate('Construction'),
    'langues-racines': n => n.navigate('Langues'),
    'recherche-ancestrale': n => n.navigate('RechercheAncestrale'),
    autres: n => n.navigate('Autres'),
    'nationalite-vip': n => n.navigate('NationaliteVip'),
    'recap-myafroorigins': n => n.navigate('RecapMyafro'),
}

const CLE_CATALOGUE = 'services-catalogue-g'
const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

/** Lignes de la table `services` : l'API d'abord (liste vide = échec côté serveur), puis Supabase anon. */
async function lireLignes(): Promise<Record<string, unknown>[]> {
    try {
        const res = await fetchWithTimeout(`${API_BASE}/api/services`, { timeoutMs: 10000 })
        const json = res.ok ? await res.json().catch(() => null) : null
        if (Array.isArray(json?.services) && json.services.length) return json.services as Record<string, unknown>[]
    } catch { /* repli ci-dessous */ }
    const { data, error } = await supabase
        .from('services')
        .select('slug, title, subtitle, price_display, is_active, order_index')
        .eq('is_active', true)
        .order('order_index', { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? []) as Record<string, unknown>[]
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function ServicesScreen({ navigation }: { navigation: any }) {
    const { t } = useLang()
    const [services, setServices] = useState<ServiceCatalogue[]>(() => etatMemorise<ServiceCatalogue[]>(CLE_CATALOGUE, []))
    const [chargement, setChargement] = useState(() => !aEnMemoire(CLE_CATALOGUE))
    const [erreur, setErreur] = useState(false)
    const [rafraichit, setRafraichit] = useState(false)
    const [recherche, setRecherche] = useState('')

    const charger = useCallback(async () => {
        /* Dernier catalogue connu d'abord (base locale), puis le serveur. */
        try {
            const locaux = await lireServices<ServiceCatalogue>()
            if (locaux.length) { setServices(locaux.map(s => ({ id: s.id, title: s.title, subtitle: s.subtitle, prix: s.prix ?? null }))); setChargement(false) }
        } catch { /* confort seulement */ }
        try {
            const lus: ServiceCatalogue[] = (await lireLignes()).map((s: Record<string, unknown>) => ({
                id: String(s.slug ?? ''),
                title: String(s.title ?? ''),
                subtitle: String(s.subtitle ?? ''),
                prix: typeof s.price_display === 'string' && s.price_display.trim() ? s.price_display.trim() : null,
            })).filter(s => s.id && s.title)
            setErreur(false)
            if (lus.length) {
                setServices(lus)
                ecrireMemoire(CLE_CATALOGUE, lus)
                void enregistrerServices(lus.map(s => ({ ...s, slug: s.id })))
            }
        } catch {
            setErreur(true)
        } finally {
            setChargement(false)
            setRafraichit(false)
        }
    }, [])

    useEffect(() => { void charger() }, [charger])

    const sections = useMemo(() => {
        const q = recherche.trim().toLowerCase()
        const garde = services.filter(s => !q || `${s.title} ${s.subtitle}`.toLowerCase().includes(q))
        return ORDRE
            .map(f => ({ f, items: garde.filter(s => (FAMILLE_DE[s.id] ?? 'installation') === f) }))
            .filter(s => s.items.length)
    }, [services, recherche])

    const ouvrir = (s: ServiceCatalogue) => {
        const ecran = ECRAN[s.id]
        if (ecran) { ecran(navigation); return }
        navigation.navigate('ServiceDetails', { serviceId: s.id, title: s.title })
    }

    return (
        <View style={styles.ecran}>
            <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingBottom: espace.e8 }}
                refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); void charger() }} tintColor={couleurs.action} colors={[couleurs.action]} />}
            >
                <Entete titre={t('Services')} actions={<ActionsRacine recherche={false} />} />
                <View style={styles.recherche}>
                    <Champ
                        libelle={t('Rechercher une prestation')}
                        value={recherche}
                        onChangeText={setRecherche}
                        returnKeyType="search"
                        autoCorrect={false}
                    />
                </View>

                {chargement && !services.length ? (
                    <View style={styles.marges}><SqueletteListe n={4} /></View>
                ) : erreur && !services.length ? (
                    <EtatErreur onReessayer={() => { setChargement(true); void charger() }} />
                ) : !sections.length ? (
                    <EtatVide
                        picto="loupe"
                        titre={t('Aucune prestation trouvée')}
                        phrase={t('Essayez un autre mot-clé.')}
                    />
                ) : (
                    sections.map(({ f, items }) => (
                        <View key={f}>
                            <View style={styles.bande}>
                                <Image source={COUVERTURE[f]} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
                                <View style={[StyleSheet.absoluteFill, styles.voile]} />
                                <Text style={[texte.titreFort, styles.bandeTitre]} accessibilityRole="header">{t(LIBELLE[f])}</Text>
                            </View>
                            <Section style={styles.sectionBande}>
                                <Groupe>
                                    {items.map(s => (
                                        <Ligne
                                            key={s.id}
                                            titre={t(s.title)}
                                            sous={[s.subtitle ? t(s.subtitle) : null, s.prix ? t(s.prix) : null].filter(Boolean).join('\n') || undefined}
                                            onPress={() => ouvrir(s)}
                                        />
                                    ))}
                                </Groupe>
                            </Section>
                        </View>
                    ))
                )}
                {erreur && services.length ? (
                    <Text style={[texte.note, styles.horsLigne]}>{t('Actualisation impossible pour le moment. Tirez pour réessayer.')}</Text>
                ) : null}
            </ScrollView>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge },
    recherche: { marginHorizontal: espace.marge, marginBottom: espace.e2 },
    bande: { height: 96, marginHorizontal: espace.marge, marginTop: espace.e5, borderRadius: rayons.tuile, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: couleurs.encre2 },
    voile: { backgroundColor: 'rgba(11,12,12,0.55)' },
    bandeTitre: { color: couleurs.surEncre, paddingHorizontal: espace.e4, paddingBottom: espace.e3 },
    sectionBande: { marginTop: espace.e2 },
    horsLigne: { color: couleurs.texte2, marginHorizontal: espace.marge + 4, marginTop: espace.e3 },
})
