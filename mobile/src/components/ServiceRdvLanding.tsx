/* ═══════════════════════════════════════════════════════════
   ServiceRdvLanding : gabarit de fiche de service SANS paiement (RDV / devis),
   refait sur le canon G (g-services\gs-business.html et ses sept frères).
   Couverture (dessin ou photo) + engagements en lignes + prestations + étapes +
   questions en divulgation ; action unique « Prendre rendez-vous » qui ouvre le
   sélecteur canon (FeuilleRdvService, API /api/rendez-vous). Aucun prix à
   l'écran : ces services s'établissent sur devis.
   Texte : /api/service-landing/<slug> (site + admin) ; repli = `content`.
═══════════════════════════════════════════════════════════ */

import React, { useEffect, useMemo, useState } from 'react'
import type { ImageSourcePropType } from 'react-native'
import { type MotifService } from './g/Dessin'
import { FeuilleRdvService } from './g/FeuilleRdvService'
import { Segmente } from './g/Segmente'
import type { ModeRdv } from './g/SelecteurRdv'
import { Etapes, FicheService, Faits, ListeSimple, Paragraphe, Questions } from './g/FicheService'
import { Groupe, Ligne, Section } from './g/Liste'
import { View } from 'react-native'
import { espace } from '../config/theme'
import { useLang } from '../contexts/LangContext'
import { fetchWithTimeout } from '../lib/fetch'
import { avecMemoire, lireMemoire } from '../lib/memoire'
import { useServiceBase } from '../lib/prix-services'
import { allerOnglet } from '../navigation/aller'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

/* Texte de la page web, servi par /api/service-landing/<slug> : défauts du
   site (frontend/lib/content/<service>.ts) + texte saisi dans l'admin. Même
   schéma que frontend/lib/content/serviceLanding.ts, champs textes seulement. */
interface LandingWeb {
    hero_badge?: string
    hero_title?: string
    hero_subtitle?: string
    hero_chips?: string[]
    piliers?: { title: string; desc: string }[]
    intro_eyebrow?: string
    intro_title?: string
    intro_text?: string
    etapes_title?: string
    etapes?: { num: string; title: string; desc: string }[]
    contrast_title?: string
    contrast_accent?: string
    contrast_intro?: string
    solo?: string[]
    avec?: string[]
    features_eyebrow?: string
    features_title?: string
    features?: string[]
    features_note?: string
    reassurance?: { title: string; desc: string }[]
    faq?: { q: string; r: string }[]
    final_title?: string
    final_text?: string
    final_note?: string
}

/* Le texte du site remplace celui de l'écran. */
function appliquerWeb(k: RdvLandingContent, w: LandingWeb): RdvLandingContent {
    const texte = (v: string | undefined, repli: string) => v || repli
    const liste = <T,>(v: T[] | undefined, repli: T[]) => (v?.length ? v : repli)
    return {
        ...k,
        title: texte(w.hero_title, k.title),
        subtitle: texte(w.hero_subtitle, k.subtitle),
        missionTitle: texte(w.intro_title, k.missionTitle),
        missionText: texte(w.intro_text, k.missionText),
        etapes: liste(w.etapes, k.etapes),
        prestaTitle: texte(w.features_title, k.prestaTitle),
        presta: liste(w.features, k.presta),
        prestaCards: k.prestaCards && w.features?.length === k.prestaCards.length
            ? k.prestaCards.map((c, i) => ({ ...c, desc: w.features![i] }))
            : k.prestaCards,
        prestaNote: w.features_note ?? k.prestaNote,
        reassurance: liste(w.reassurance, k.reassurance),
        faq: liste(w.faq, k.faq),
    }
}

export interface RdvLandingContent {
    serviceLabel: string
    /** Écran dédié à ouvrir au lieu de la prise de rendez-vous (Guide Culturel). */
    primaryScreen?: string
    shareMessage: string
    badge: string
    title: string
    subtitle: string
    chips: { label: string }[]
    trust: string[]
    piliers: { title: string; desc: string }[]
    missionEyebrow: string
    missionTitle: string
    missionText: string
    etapesEyebrow: string
    etapes: { num: string; title: string; desc: string }[]
    contrastEyebrow: string
    contrastPre: string
    contrastAccent: string
    contrastPost?: string
    contrastSub: string
    soloTitle: string
    solo: string[]
    avecTitle: string
    avec: string[]
    prestaEyebrow: string
    prestaTitle: string
    presta: string[]
    prestaNote: string
    /** « Détail des services » en lignes à deux niveaux (Autres Services). */
    prestaCards?: { title: string; desc: string }[]
    reassurance: { title: string; desc: string }[]
    /** Faits du service en tête de fiche (libellé, valeur) : remplacent la triade de réassurance du site,
        qui n'est plus affichée. Chaque valeur reprend un texte du site (frontend/lib/content). */
    faits: { titre: string; valeur: string }[]
    faqEyebrow: string
    faq: { q: string; r: string }[]
    finalTitle: string
    finalText: string
    finalNote: string
    primaryCtaLabel: string
    stickyLabel: string
    stickyValue: string
    stickyBtnLabel: string
    /** Bloc « Choisir mon format » (Langues & Racines) : rien de choisi d'office. */
    formatSelector?: {
        eyebrow: string
        title: string
        formatLabel: string
        formats: { label: string }[]
        languesLabel: string
        langues: string[]
        niveauLabel: string
        niveaux: string[]
        note: string
    }
    stickyScrollToSelector?: boolean
    /** `presta` se lit dans l'ordre : lignes numérotées. */
    prestaEtapes?: boolean
    /** L'action principale = « Nous contacter » (Autres Services). */
    primaryContact?: boolean
}

/* Fiches en couverture + parties (Aperçu, Étapes, Questions), comme Nationalité et
   Recherche ancestrale ; les autres gardent la page continue. */
const PAR_PARTIES = new Set(['investissement', 'construction', 'culture'])
type Partie = 'apercu' | 'etapes' | 'questions'

/** Façon d'échanger déduite du format choisi sur la fiche (Langues) ; sinon rien. */
function modeDuFormat(format: string | null): ModeRdv | undefined {
    if (!format) return undefined
    if (/visio/i.test(format)) return 'visio'
    if (/pr[ée]sentiel/i.test(format)) return 'presentiel'
    return undefined
}

export interface CouvertureService { motif?: MotifService; photo?: ImageSourcePropType; photoRatio?: number; objet?: ImageSourcePropType }

export default function ServiceRdvLanding({ navigation, content, slug, slugCatalogue, couverture, dejaSuivi }: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    navigation: any
    /** Repli : texte du site recopié dans l'écran (premier lancement hors ligne). */
    content: RdvLandingContent
    /** Slug de /api/service-landing/<slug>. Absent : seul `content` est affiché. */
    slug?: string
    couverture: CouvertureService
    /** Slug du catalogue (`services.slug`) quand il diffère de `slug` : libellé lu en base. */
    slugCatalogue?: string
    /** Le client suit déjà ce sujet : l'action devient « Suivre ma demande ». */
    dejaSuivi?: { titre: string; sous?: string; libelle: string; onPress: () => void }
}) {
    const { t } = useLang()
    const cle = `service-landing:${slug}`
    const [web, setWeb] = useState<LandingWeb | null>(() => (slug ? lireMemoire<LandingWeb>(cle) : null))
    useEffect(() => {
        if (!slug) return
        let annule = false
        void avecMemoire<LandingWeb>(
            cle,
            async () => {
                const r = await fetchWithTimeout(`${API_BASE}/api/service-landing/${slug}`, { timeoutMs: 8000 })
                const j = r.ok ? await r.json() : null
                return j?.content ? (j.content as LandingWeb) : null
            },
            (contenu) => { if (!annule) setWeb(contenu) },
            { fraicheurMs: 10 * 60_000 },
        )
        return () => { annule = true }
    }, [slug, cle])
    const k = useMemo(() => (web ? appliquerWeb(content, web) : content), [content, web])

    const fs = k.formatSelector
    const [format, setFormat] = useState<string | null>(null)
    const [langue, setLangue] = useState<string | null>(null)
    const [niveau, setNiveau] = useState<string | null>(null)
    const [rdv, setRdv] = useState(false)
    const [partie, setPartie] = useState<Partie>('apercu')
    const parties = !!slug && PAR_PARTIES.has(slug)
    /* Libellé affiché = titre lu en base (services.title), sinon celui de l'écran ;
       la clé envoyée au serveur reste `serviceLabel`. */
    const { service: serviceBase } = useServiceBase(slugCatalogue ?? slug ?? '')
    const libelle = serviceBase?.title || k.serviceLabel

    const choixManquant = fs && (!format || !langue || !niveau)
    const contexte = fs && format && langue && niveau
        ? `${libelle} : ${format.toLowerCase()}, ${langue.toLowerCase()}, ${niveau.toLowerCase()}`
        : libelle

    const primaire = dejaSuivi
        ? { libelle: dejaSuivi.libelle, onPress: dejaSuivi.onPress }
        : k.primaryContact
        ? { libelle: t('Nous contacter'), onPress: () => allerOnglet(navigation, 'Messages') }
        : k.primaryScreen
            ? { libelle: t(k.primaryCtaLabel), onPress: () => navigation.navigate(k.primaryScreen) }
            : { libelle: t('Prendre rendez-vous'), onPress: () => setRdv(true) }

    return (
        <>
            <FicheService
                titre={t(libelle)}
                sousTitre={t(k.title)}
                motif={couverture.motif}
                photo={couverture.photo}
                photoRatio={couverture.photoRatio}
                objet={couverture.objet}
                navigation={navigation}
                partage={k.shareMessage}
                action={{
                    ...primaire,
                    desactive: !!choixManquant,
                    raison: choixManquant ? t('Choisissez le format, la langue et le niveau.') : undefined,
                }}
                resume={dejaSuivi || k.primaryScreen || k.primaryContact ? undefined : { libelle: t('Devis'), valeur: t('Établi en rendez-vous') }}
            >
                {dejaSuivi ? (
                    <Section>
                        <Groupe><Ligne titre={dejaSuivi.titre} sous={dejaSuivi.sous} onPress={dejaSuivi.onPress} /></Groupe>
                    </Section>
                ) : null}
                {parties ? (
                    <View style={{ marginTop: espace.e4, marginHorizontal: espace.marge }}>
                        <Segmente<Partie>
                            libelle={t('Parties de la fiche')}
                            valeur={partie}
                            onChange={setPartie}
                            segments={[
                                { cle: 'apercu', libelle: t('Aperçu') },
                                { cle: 'etapes', libelle: t('Étapes') },
                                { cle: 'questions', libelle: t('Questions') },
                            ]}
                        />
                    </View>
                ) : null}

                {!parties || partie === 'apercu' ? (
                    <>
                        <Faits lignes={k.faits.map(f => ({ titre: t(f.titre), valeur: t(f.valeur) }))} />
                        <Paragraphe>{t(k.subtitle)}</Paragraphe>

                        {fs ? (
                            <>
                                <ChoixDonnee titre={t(fs.formatLabel)} options={fs.formats.map(f => f.label)} valeur={format} onChoix={setFormat} t={t} />
                                <ChoixDonnee titre={t(fs.languesLabel)} options={fs.langues} valeur={langue} onChoix={setLangue} t={t} />
                                <ChoixDonnee titre={t(fs.niveauLabel)} options={fs.niveaux} valeur={niveau} onChoix={setNiveau} t={t} pied={t(fs.note)} />
                            </>
                        ) : null}

                        {k.prestaCards ? (
                            <Section titre={t(k.prestaTitle)} pied={k.prestaNote ? t(k.prestaNote) : undefined}>
                                <Groupe>
                                    {k.prestaCards.map(c => <Ligne key={c.title} type="valeur" titre={t(c.title)} sous={t(c.desc)} />)}
                                </Groupe>
                            </Section>
                        ) : k.prestaEtapes ? (
                            <>
                                <Etapes titre={t(k.prestaTitle)} etapes={k.presta.map(p => ({ titre: t(p) }))} />
                                {k.prestaNote ? <Paragraphe>{t(k.prestaNote)}</Paragraphe> : null}
                            </>
                        ) : (
                            <ListeSimple titre={t(k.prestaTitle)} items={k.presta.map(p => t(p))} pied={k.prestaNote ? t(k.prestaNote) : undefined} />
                        )}
                    </>
                ) : null}
                {!parties || partie === 'etapes' ? (
                    <Etapes titre={t(k.etapesEyebrow)} etapes={k.etapes.map(e => ({ titre: t(e.title), desc: t(e.desc) }))} />
                ) : null}
                {!parties || partie === 'questions' ? (
                    <Questions titre={t(k.faqEyebrow)} items={k.faq.map(f => ({ q: t(f.q), r: t(f.r) }))} />
                ) : null}
            </FicheService>

            <FeuilleRdvService visible={rdv} onFermer={() => setRdv(false)} service={k.serviceLabel} contexte={contexte} modeFige={modeDuFormat(format)} />
        </>
    )
}

/** Choix d'une donnée en lignes radio du canon : rien de choisi à l'ouverture. */
function ChoixDonnee({ titre, options, valeur, onChoix, pied, t }: {
    titre: string; options: string[]; valeur: string | null; onChoix: (v: string) => void; pied?: string; t: (s: string) => string
}) {
    return (
        <Section titre={titre} pied={pied}>
            <Groupe role="radiogroup" libelle={titre}>
                {options.map(o => <Ligne key={o} type="radio" titre={t(o)} coche={o === valeur} onPress={() => onChoix(o)} />)}
            </Groupe>
        </Section>
    )
}
