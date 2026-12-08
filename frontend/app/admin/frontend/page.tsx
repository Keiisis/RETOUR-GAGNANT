'use client'

import { T } from '@/lib/translation';
import Link from 'next/link'
import { motion } from 'framer-motion'
import { Globe, MapTrifold as Map, ShieldCheck, Sparkle as Sparkles, Users, Image as ImageIcon, Flag, BookOpen, ArrowRight, FileText, Palette, CreditCard } from '@phosphor-icons/react';

const frontendSections = [
    {
        title: 'Contenu des pages',
        description: 'Modifiez les textes, valeurs, équipes et informations affichés sur les pages À Propos, Notre Histoire, Contact et Simulateur.',
        icon: FileText,
        href: '/admin/page-content',
        color: '#008751',
        count: 'Textes & données',
    },
    {
        title: 'Patrimoine & culture',
        description: 'Gérez les sites culturels et historiques du Bénin affichés dans la section Patrimoine.',
        icon: Map,
        href: '/admin/patrimoine',
        color: '#E8112D',
        count: 'Sites & lieux',
    },
    {
        title: 'Services',
        description: 'Créez et modifiez les services proposés par Retour Gagnant affichés sur la page Services.',
        icon: ShieldCheck,
        href: '/admin/services',
        color: '#008751',
        count: 'Offres & prestations',
    },
    {
        title: 'Parcours client',
        description: 'Configurez les étapes du parcours d\'accompagnement affichées sur la page d\'accueil.',
        icon: Sparkles,
        href: '/admin/process-steps',
        color: '#FCD116',
        count: 'Étapes & processus',
    },
    {
        title: 'Témoignages',
        description: 'Gérez les avis et témoignages clients affichés sur le site pour renforcer la confiance.',
        icon: Users,
        href: '/admin/testimonials',
        color: '#008751',
        count: 'Avis clients',
    },
    {
        title: 'Galerie photos',
        description: 'Ajoutez, modifiez ou supprimez les images de la galerie photo du site.',
        icon: ImageIcon,
        href: '/admin/gallery',
        color: '#E8112D',
        count: 'Images & médias',
    },
    {
        title: 'Partenaires',
        description: 'Gérez le répertoire des partenaires et entreprises alliées affichés sur la page Partenaires.',
        icon: Flag,
        href: '/admin/partenaires',
        color: '#FCD116',
        count: 'Réseau & alliés',
    },
    {
        title: 'Blog / Articles',
        description: 'Rédigez et publiez des articles de blog pour informer et engager votre audience.',
        icon: BookOpen,
        href: '/admin/blog',
        color: '#008751',
        count: 'Rédaction & SEO',
    },
    {
        title: 'Notre Histoire',
        description: 'Éditez tous les contenus, textes, photos et portraits de la page Notre Histoire : héros, chapitres, architectes, logo, confiance.',
        icon: BookOpen,
        href: '/admin/notre-histoire',
        color: '#FCD116',
        count: 'Histoire & identité',
    },
    {
        title: 'Design : Cartes de visite',
        description: 'Générez des cartes de visite professionnelles recto/verso pour vos agents. Téléchargement PNG ou PDF, attribution directe depuis l\'admin.',
        icon: CreditCard,
        href: '/admin/design',
        color: '#FCD116',
        count: 'Cartes & identité',
    },
    {
        title: 'Grille tarifaire',
        description: 'Configurez et gérez les grilles tarifaires officielles (Documents & Identité) de Retour Gagnant, et téléchargez les versions PDF officielles.',
        icon: FileText,
        href: '/admin/grille-tarifaire',
        color: '#008751',
        count: 'Tarifs & PDF',
    },
]

export default function AdminFrontendHub() {
    return (
        <div className="space-y-8">
            {/* Header */}
            <div className="relative overflow-hidden rounded-xl     border border-panel-border p-8">
                <div className="absolute top-0 right-0 w-64 h-64 bg-panel-badge rounded-full blur-[100px]" />
                <div className="relative z-10">
                    <div className="flex items-center gap-3 mb-3">
                        <div className="w-12 h-12 rounded-xl bg-panel-accent-soft border border-panel-border-strong flex items-center justify-center">
                            <Palette size={24} className="text-panel-accent" />
                        </div>
                        <div>
                            <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading"><T>Gestion du frontend</T></h1>
                            <p className="text-panel-muted text-sm"><T>Tout le contenu visible sur votre site public</T></p>
                        </div>
                    </div>
                    <p className="text-panel-muted text-sm max-w-2xl mt-4">
                        Cette section regroupe tous les éléments modifiables de votre site web.
                        Chaque modification est instantanément reflétée sur le site sans toucher au code source.
                    </p>
                </div>
            </div>

            {/* Grid of sections */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {frontendSections.map((section, index) => (
                    <motion.div
                        key={section.href}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4, delay: index * 0.05 }}
                    >
                        <Link href={section.href} className="block group">
                            <div className="h-full bg-panel-surface border border-panel-border rounded-xl p-5 hover:border-panel-border hover:bg-panel-hover transition-colors duration-300">
                                {/* Top row */}
                                <div className="flex items-start justify-between mb-4">
                                    <div
                                        className={`w-11 h-11 rounded-xl flex items-center justify-center border ${section.color === '#008751' ? 'bg-panel-accent-soft border-panel-border-strong' :
                                                section.color === '#E8112D' ? 'bg-panel-badge border-panel-border' :
                                                    'bg-panel-badge border-panel-border-strong'
                                            }`}
                                    >
                                        <section.icon size={20} className={
                                            section.color === '#008751' ? 'text-panel-accent' :
                                                section.color === '#E8112D' ? 'text-panel-retard' :
                                                    'text-panel-accent'
                                        } />
                                    </div>
                                    <ArrowRight
                                        size={16}
                                        className="text-panel-faint group-hover:text-panel-heading  transition-colors"
                                    />
                                </div>

                                {/* Content */}
                                <h3 className="font-medium text-panel-heading text-sm mb-1.5 group-hover:text-panel-accent transition-colors">
                                    {section.title}
                                </h3>
                                <p className="text-panel-muted text-xs leading-relaxed mb-3 line-clamp-2">
                                    {section.description}
                                </p>

                                {/* Badge */}
                                <span
                                    className={`inline-block text-xs font-medium   px-2 py-0.5 rounded-full ${section.color === '#008751' ? 'bg-panel-accent-soft text-panel-accent' :
                                            section.color === '#E8112D' ? 'bg-panel-badge text-panel-retard' :
                                                'bg-panel-badge text-panel-accent'
                                        }`}
                                >
                                    {section.count}
                                </span>
                            </div>
                        </Link>
                    </motion.div>
                ))}
            </div>

            {/* Quick tip */}
            <div className="bg-panel-surface border border-panel-border-strong rounded-xl p-4 flex items-start gap-3">
                <Globe size={18} className="text-panel-accent mt-0.5 flex-shrink-0" />
                <div>
                    <p className="text-sm text-panel-text font-medium"><T>Astuce</T></p>
                    <p className="text-xs text-panel-muted mt-0.5">
                        Toutes les modifications effectuées ici sont appliquées en temps réel sur le site.
                        Les données en cache sont automatiquement rafraîchies à chaque visite.
                    </p>
                </div>
            </div>
        </div>
    )
}
