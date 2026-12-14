'use client';

import { useState, useEffect } from 'react';
import Link from "next/link";
import Image from "next/image";
import { usePathname } from 'next/navigation';
import { List, X, ShoppingBag } from '@phosphor-icons/react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import ClientBell from './ClientBell';
import { useCart } from '@/lib/store/cartStore';
import { useTranslation, T } from '@/lib/translation';
import { LanguageSwitcher } from './LanguageSwitcher';

export default function Header() {
    const { itemCount, openCart } = useCart();
    const { t } = useTranslation();
    const navLinks = [
        { label: t("Accueil"), href: "/" },
        { label: t("Services"), href: "/services" },
        { label: t("Nationalité"), href: "/nationalite" },
        { label: t("Notre histoire"), href: "/notre-histoire" },
        { label: t("Histoires"), href: "/histoires" },
        { label: t("Événements"), href: "/evenements" },
        { label: t("Boutique"), href: "/boutique" },
        { label: t("Blog"), href: "/blog" },
        { label: t("Contact"), href: "/contact" },
    ];
    const [isScrolled, setIsScrolled] = useState(false);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    // « /index » = accueil rendu par une régénération ISR (voir Breadcrumbs).
    const pathname = usePathname().replace(/\/index$/, '') || '/';
    // Fond transparent seulement sur le haut de l'accueil (voile sombre de la
    // vidéo derrière) ; partout ailleurs, barre sombre : menu toujours lisible.
    const solide = isScrolled || pathname !== '/';

    // Menu mobile ouvert : Échap le ferme, la page derrière ne défile plus et
    // sort du parcours clavier (inert).
    useEffect(() => {
        if (!isMobileMenuOpen) return;
        const derriere = [document.getElementById('contenu'), document.querySelector('footer')].filter(Boolean) as HTMLElement[];
        const fermer = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsMobileMenuOpen(false); };
        document.body.style.overflow = 'hidden';
        derriere.forEach(el => { el.inert = true; });
        window.addEventListener('keydown', fermer);
        return () => {
            document.body.style.overflow = '';
            derriere.forEach(el => { el.inert = false; });
            window.removeEventListener('keydown', fermer);
        };
    }, [isMobileMenuOpen]);

    useEffect(() => {
        const handleScroll = () => {
            setIsScrolled(window.scrollY > 50);
        };
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);


    return (
        <>
            {/* En-tête : hauteur fixe de 80 px (= marge haute du contenu), aucun saut au défilement */}
            <motion.header
                id="main-header"
                // Visible dès le HTML : plus d'entrée animée depuis l'invisible
                // (la navigation attendait le JavaScript ; audit I3, 01/12/2026).
                initial={false}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                className={cn(
                    "fixed top-0 left-0 w-full z-50 h-20 flex items-center transition-[background-color,border-color] duration-300 border-b",
                    solide
                        ? "bg-[#05080a]/90 backdrop-blur-xl border-white/10"
                        : "bg-gradient-to-b from-black/50 to-transparent border-transparent"
                )}
            >
                <div className="container mx-auto px-4 sm:px-6 xl:px-8 flex justify-between items-center gap-4 max-w-[1600px]">
                    {/* Logo Section & Mobile Language Switcher */}
                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                        <Link prefetch={false} href="/" className="flex items-center gap-2 sm:gap-3 group shrink-0">
                            <div className="relative w-11 h-11 sm:w-12 sm:h-12 overflow-hidden rounded-full border border-white/10 group-hover:border-[#FCD116]/60 transition-colors duration-300 bg-white">
                                <Image
                                    src="/images/logo.jpg"
                                    alt={t("Retour Gagnant Logo")}
                                    fill
                                    priority
                                    sizes="48px"
                                    className="object-cover"
                                />
                            </div>
                            <div className="flex flex-col">
                                <span className="font-heading font-black text-[15px] sm:text-xl xl:text-2xl tracking-tight leading-none">
                                    <span className="text-[#19b26f]">RETOUR</span> <span className="text-[#ff4a5f]">GAGNANT</span>
                                </span>
                                <span className="mt-1 text-xs font-bold tracking-[0.4em] uppercase font-sans text-white/80">
                                    BÉNIN
                                </span>
                            </div>
                        </Link>
                        <div className="xl:hidden ml-1">
                            <LanguageSwitcher />
                        </div>
                    </div>

                    {/* Menu bureau (à partir de 1280 px) ; le logo mène à l'accueil.
                        Liens resserrés sous 1536 px depuis l'onglet « Histoires » (8 liens) :
                        à 12 px de marge, ils débordaient de la barre jusqu'à 1460 px de large. */}
                    <nav className="hidden xl:flex flex-1 min-w-0 items-center justify-center">
                        <div className="flex items-center gap-1">
                            {navLinks.filter(link => link.href !== '/').map((link) => {
                                const isActive = pathname === link.href || (link.href !== '/' && pathname.startsWith(link.href));
                                return (
                                    <Link
                                        key={link.label}
                                        href={link.href}
                                        aria-current={isActive ? 'page' : undefined}
                                        className={cn(
                                            "relative px-1.5 2xl:px-3 py-3 text-[15px] font-medium transition-colors duration-200 font-geist whitespace-nowrap",
                                            isActive ? "text-white" : "text-white/80 hover:text-white"
                                        )}
                                    >
                                        {link.label}
                                        {isActive && <span aria-hidden className="absolute inset-x-1.5 2xl:inset-x-3 bottom-1.5 h-0.5 rounded-full bg-[#FCD116]" />}
                                    </Link>
                                )
                            })}
                        </div>
                    </nav>

                    {/* User Area & Rendez-vous Button */}
                    <div className="hidden xl:flex items-center gap-3 shrink-0">
                        {/* Language Switcher */}
                        <LanguageSwitcher />

                        {/* Cart Button */}
                        <button
                            onClick={openCart}
                            aria-label={t("Ouvrir le panier")}
                            className="relative p-2.5 text-white/80 hover:text-[#FCD116] transition-colors"
                        >
                            <ShoppingBag size={24} />
                            {itemCount > 0 && (
                                <span className="absolute -top-1 -right-1 bg-[#E8112D] text-white text-[10px] font-bold w-5 h-5 flex items-center justify-center rounded-full border-2 border-[#05080a]">
                                    {itemCount}
                                </span>
                            )}
                        </button>

                        <ClientBell />

                        {/* Contour : le hero porte déjà le bouton plein vers /rendez-vous */}
                        <Button asChild className="font-semibold rounded-full px-6 h-12 text-[15px] font-geist transition-colors duration-200 bg-transparent border border-white/60 text-white hover:bg-white hover:text-[#0f141e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FCD116]">
                            <Link prefetch={false} href="/rendez-vous"><T>Appel gratuit</T></Link>
                        </Button>
                    </div>

                    {/* Mobile Toggle and Cart */}
                    <div className="flex items-center gap-1 xl:hidden">
                        <button
                            onClick={openCart}
                            className="relative p-2.5 text-white/80 hover:text-[#FCD116] transition-colors shrink-0"
                            aria-label={t("Ouvrir le panier")}
                        >
                            <ShoppingBag size={24} />
                            {itemCount > 0 && (
                                <span className="absolute -top-1 -right-1 bg-[#E8112D] text-white text-[10px] font-bold w-5 h-5 flex items-center justify-center rounded-full border-2 border-[#05080a]">
                                    {itemCount}
                                </span>
                            )}
                        </button>

                        <button
                            className="p-2.5 shrink-0 rounded-xl hover:bg-white/5 transition-colors"
                            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                            aria-label={isMobileMenuOpen ? t("Fermer le menu") : t("Ouvrir le menu")}
                            aria-expanded={isMobileMenuOpen}
                            aria-controls="menu-mobile"
                        >
                            {isMobileMenuOpen ?
                                <X size={26} className="text-white" /> :
                                <List size={26} className="text-white" />
                            }
                        </button>
                    </div>
                </div>
            </motion.header>

            {/* Mobile Menu */}
            <AnimatePresence>
                {isMobileMenuOpen && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        transition={{ duration: 0.2, ease: "easeOut" }}
                        id="menu-mobile"
                        role="dialog"
                        aria-modal="true"
                        aria-label={t("Menu")}
                        className="fixed inset-0 bg-[#05080a] z-[45] xl:hidden flex flex-col pt-24"
                    >
                        <nav className="flex-1 flex flex-col items-center justify-center gap-6 w-full px-8 pb-12 overflow-y-auto nexus-scrollbar">
                            {navLinks.map((link, idx) => (
                                <motion.div
                                    key={link.label}
                                    initial={{ opacity: 0, y: 20 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ delay: idx * 0.05 + 0.1 }}
                                    className="w-full"
                                >
                                    <Link
                                        href={link.href}
                                        onClick={() => setIsMobileMenuOpen(false)}
                                        className={cn(
                                            "text-2xl font-semibold font-geist transition-all w-full text-center block py-3 border-b border-white/5",
                                            pathname === link.href ? "text-[#FCD116]" : "text-white/70 hover:text-white"
                                        )}
                                    >
                                        {link.label}
                                    </Link>
                                </motion.div>
                            ))}
                            <motion.div
                                className="pt-4 w-full max-w-sm"
                                initial={{ opacity: 0, scale: 0.9 }}
                                animate={{ opacity: 1, scale: 1 }}
                                transition={{ delay: 0.4 }}
                            >
                                <Button asChild className="w-full h-14 text-lg font-semibold bg-[#008751] text-white hover:bg-[#006e42] rounded-2xl border-none transition-colors active:scale-95">
                                    <Link prefetch={false} href="/rendez-vous" onClick={() => setIsMobileMenuOpen(false)}>
                                        {t("Réserver mon appel gratuit")}
                                    </Link>
                                </Button>
                            </motion.div>
                        </nav>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
}
