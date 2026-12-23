/* Catalogue des services : lecture (useCatalogue) et familles en bandes photo (Familles).
   Partagé par Démarches (lancer une démarche) et Services (la recherche).
   PRIX (décision de Kevin) : lus en base (colonne `price_display`) par GET /api/services
   (repli : Supabase anon si l'API ne répond pas), jamais écrits dans le code. Ordre : lecture serveur,
   puis dernier catalogue en mémoire / base locale, sinon rien d'affiché (la fiche du service dit
   « Prix indisponible »). */

import React, { useCallback, useEffect, useState } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { useNavigation, type NavigationProp } from '@react-navigation/native'
import { supabase } from '../../config/supabase'
import { couleurs, espace, rayons, remplir, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { fetchWithTimeout } from '../../lib/fetch'
import { lireServices, enregistrerServices } from '../../lib/db/depots'
import { aEnMemoire, ecrireMemoire, etatMemorise } from '../../lib/memoire'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { Groupe, Ligne, Section } from './Liste'

export interface ServiceCatalogue { id: string; title: string; subtitle: string; prix: string | null }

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
type Ecran = 'Fa' | 'Permis' | 'Logement' | 'Sejours' | 'Business' | 'Investissement' | 'Culture' | 'Passeport'
    | 'Construction' | 'Langues' | 'RechercheAncestrale' | 'Autres' | 'NationaliteVip' | 'RecapMyafro'
const ECRAN: Record<string, Ecran | undefined> = {
    'consultation-fa-racines': 'Fa', 'permis-conduire': 'Permis', logement: 'Logement', sejours: 'Sejours', business: 'Business',
    investissement: 'Investissement', culture: 'Culture', passeport: 'Passeport', construction: 'Construction', 'langues-racines': 'Langues',
    'recherche-ancestrale': 'RechercheAncestrale', autres: 'Autres', 'nationalite-vip': 'NationaliteVip', 'recap-myafroorigins': 'RecapMyafro',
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

export function useCatalogue() {
    const [services, setServices] = useState<ServiceCatalogue[]>(() => etatMemorise<ServiceCatalogue[]>(CLE_CATALOGUE, []))
    const [chargement, setChargement] = useState(() => !aEnMemoire(CLE_CATALOGUE))
    const [erreur, setErreur] = useState(false)

    const lire = useCallback(async () => {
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
        }
    }, [])
    useEffect(() => { void lire() }, [lire])

    const relire = useCallback(() => { setChargement(true); return lire() }, [lire])
    return { services, chargement, erreur, relire }
}

/** Une bande photo par famille, puis une ligne par service. */
export function Familles({ services }: { services: ServiceCatalogue[] }) {
    const { t } = useLang()
    const navigation = useNavigation<NavigationProp<RootStackParamList>>()
    const ouvrir = (s: ServiceCatalogue) => {
        const ecran = ECRAN[s.id]
        if (ecran) navigation.navigate(ecran)
        else navigation.navigate('ServiceDetails', { serviceId: s.id, title: s.title })
    }
    return ORDRE.map(f => {
        const items = services.filter(s => (FAMILLE_DE[s.id] ?? 'installation') === f)
        if (!items.length) return null
        return (
            <View key={f}>
                <View style={styles.bande}>
                    <Image source={COUVERTURE[f]} style={remplir} resizeMode="cover" accessibilityIgnoresInvertColors />
                    <View style={[StyleSheet.absoluteFill, styles.voile]} />
                    <Text style={[texte.titreFort, styles.bandeTitre]} accessibilityRole="header">{t(LIBELLE[f])}</Text>
                </View>
                <Section style={styles.lignes}>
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
        )
    })
}

const styles = StyleSheet.create({
    bande: { height: 96, marginHorizontal: espace.marge, marginTop: espace.e5, borderRadius: rayons.tuile, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: couleurs.encre2 },
    voile: { backgroundColor: 'rgba(11,12,12,0.55)' },
    bandeTitre: { color: couleurs.surEncre, paddingHorizontal: espace.e4, paddingBottom: espace.e3 },
    lignes: { marginTop: espace.e2 },
})
