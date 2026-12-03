// Page /nationalite rendue CÔTÉ SERVEUR (03/12/2026) : titres, étapes, pièces et
// FAQ lus dans la base ici, donc présents dans le HTML (Google, IA) dès le premier
// affichage. Avant, la page était un composant client qui montrait un indicateur
// de chargement : le HTML servi n'avait ni H1, ni texte, ni FAQ.
// Mise à jour en moins d'une minute après une modification dans l'admin.
import Nationalite, { type FaqNationalite } from './Nationalite'
import type { Piece } from '@/components/nationalite/DossierPieces'
import { lireLignes } from '@/lib/contenu-page'
import { breadcrumbLd, faqLd, ldJson, serviceLd } from '@/lib/seo'
import { NATIONALITE_DESCRIPTION } from './meta'

export const revalidate = 60

export default async function NationalitePage() {
    const [lignes, faqs, docs] = await Promise.all([
        lireLignes<{ section_key: string; content_fr: string }>('nationality_page_content', 'section_key, content_fr', { egal: ['is_active', true] }),
        lireLignes<FaqNationalite>('nationality_faq', 'id, question_fr, answer_fr', { egal: ['is_active', true], tri: ['sort_order', true] }),
        lireLignes<Piece>('nationality_required_docs', 'id, label_fr, description_fr', { egal: ['is_active', true], tri: ['sort_order', true] }),
    ])
    const content: Record<string, string> = Object.fromEntries(lignes.filter(l => l.content_fr).map(l => [l.section_key, l.content_fr]))
    // Replis : délai officiel (3 mois après le dossier complet) et frais affichés par myafroorigins.bj.
    content.processing_time ||= '3 mois'
    content.platform_fee ||= '100 $'

    const ld = [
        serviceLd('Accompagnement à la nationalité béninoise des Afro-descendants', NATIONALITE_DESCRIPTION, '/nationalite'),
        breadcrumbLd([['Accueil', '/'], ['Nationalité', '/nationalite']]),
        ...(faqs.length ? [faqLd(faqs.map(f => ({ q: f.question_fr, r: f.answer_fr })))] : []),
    ]
    return (
        <>
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(ld) }} />
            <Nationalite content={content} faqs={faqs} docs={docs} />
        </>
    )
}
