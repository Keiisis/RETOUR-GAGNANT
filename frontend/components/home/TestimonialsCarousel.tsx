'use client';

import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Quote, Star, Send, CheckCircle, MapPin, User, Briefcase, MessageSquare, Camera } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Image from 'next/image';
import { supabase } from '@/lib/supabase';
import { useTranslation, T } from "@/lib/translation";

interface Testimonial {
    id: string | number;
    name: string;
    role: string;
    text: string;
    location: string;
    rating: number;
    service: string;
    photoUrl?: string;
}

// Plus aucun avis écrit dans le code (30/11/2026) : seuls les avis publiés
// en base s'affichent ; sans avis, la liste est masquée.



function TestimonialCard({ item }: { item: Testimonial }) {
    const { t } = useTranslation();
    return (
        <div className="w-[85vw] max-w-[380px] shrink-0 snap-start md:w-auto md:max-w-none">
            <div className="relative bg-white/90 backdrop-blur-md rounded-3xl p-8 shadow-xl border border-white/20 hover:border-[#FCD116]/50 transition-all duration-300 h-full group overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-[#008751] via-[#FCD116] to-[#E8112D]" />
                <div className="absolute top-6 right-6 opacity-10">
                    <Quote size={60} className="text-[#008751]" />
                </div>
                <div className="flex items-center gap-4 mb-6 relative z-10">
                    <div className="w-14 h-14 rounded-full border-2 border-[#FCD116] p-0.5 shadow-sm overflow-hidden bg-gray-50 flex-shrink-0">
                        {item.photoUrl ? (
                            <Image
                                src={item.photoUrl}
                                alt={item.name}
                                width={56}
                                height={56}
                                className="w-full h-full object-cover rounded-full"
                            />
                        ) : (
                            <div className="w-full h-full rounded-full bg-gradient-to-br from-[#008751] to-[#006039] flex items-center justify-center text-white font-bold text-lg">
                                {item.name.charAt(0)}
                            </div>
                        )}
                    </div>
                    <div>
                        <p className="font-bold text-[#1a2332] text-lg leading-tight">{item.name}</p>
                        <p className="text-xs text-[#E8112D] font-medium flex items-center gap-1 uppercase tracking-wider mt-0.5">
                            {t(item.role)}
                        </p>
                    </div>
                </div>
                <div className="flex gap-1 mb-4">
                    {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                            key={i}
                            size={14}
                            className={`${i < item.rating ? "text-[#FCD116] fill-[#FCD116]" : "text-gray-200"} transition-colors`}
                        />
                    ))}
                </div>
                <p className="text-gray-700 leading-relaxed mb-6 text-[15px] relative z-10">
                    &ldquo;{t(item.text)}&rdquo;
                </p>
                <div className="flex items-center justify-between pt-4 border-t border-gray-100/50">
                    <div className="flex items-center gap-1.5 text-gray-500 text-xs">
                        <MapPin size={12} />
                        <span>{item.location}</span>
                    </div>
                    <span className="text-xs font-bold px-2 py-1 rounded bg-[#008751]/10 text-[#00643C] uppercase tracking-wide">
                        {t(item.service)}
                    </span>
                </div>
            </div>
        </div>
    );
}

function SubmissionForm() {
    const { t } = useTranslation();
    const [formData, setFormData] = useState({ name: '', role: '', location: '', text: '', service: '', rating: 5 });
    const [photo, setPhoto] = useState<File | null>(null);
    const [isSubmitted, setIsSubmitted] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setPhoto(e.target.files[0]);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);

        try {
            let photoUrl = null;
            if (photo) {
                const fileExt = photo.name.split('.').pop();
                const fileName = `${Math.random()}.${fileExt}`;
                const { error: uploadError } = await supabase.storage
                    .from('testimonials')
                    .upload(fileName, photo);

                if (!uploadError) {
                    const { data: { publicUrl } } = supabase.storage.from('testimonials').getPublicUrl(fileName);
                    photoUrl = publicUrl;
                }
                // Photo upload failure is non-blocking : testimonial still submits
            }

            const res = await fetch('/api/testimonials', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...formData,
                    photo_url: photoUrl,
                }),
            });

            if (!res.ok) {
                const errData = await res.json();
                throw new Error(errData.error || 'Erreur serveur');
            }

            setIsSubmitted(true);
        } catch (error) {
            console.error("Submission failed", error);
            alert(t("Erreur lors de l'envoi. Veuillez réessayer."));
        } finally {
            setIsLoading(false);
        }
    };


    if (isSubmitted) {
        return (
            <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="text-center py-16 px-8 bg-white/80 backdrop-blur-xl rounded-3xl border border-white/40 shadow-2xl"
            >
                <div className="w-24 h-24 mx-auto mb-6 rounded-full bg-gradient-to-tr from-[#008751] to-[#FCD116] p-1 shadow-lg animate-pulse">
                    <div className="w-full h-full bg-white rounded-full flex items-center justify-center">
                        <CheckCircle size={48} className="text-[#008751]" />
                    </div>
                </div>
                <h3 className="text-3xl font-bold text-[#1a2332] mb-3 font-fraunces"><T>Merci !</T></h3>
                <p className="text-gray-600 max-w-xs mx-auto"><T>Votre témoignage a été reçu. Il sera publié après validation.</T></p>
                <Button
                    variant="ghost"
                    className="mt-8 text-[#008751] hover:bg-[#008751]/10"
                    onClick={() => { setIsSubmitted(false); setFormData({ name: '', role: '', location: '', text: '', service: '', rating: 5 }); setPhoto(null); }}
                >
                    <T>Envoyer un autre avis</T>
                </Button>
            </motion.div>
        );
    }

    return (
        <div className="relative">
            <div className="absolute inset-0 bg-white/60 backdrop-blur-xl rounded-[2rem] border border-white/40 shadow-2xl z-0" />
            <motion.form
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6 }}
                onSubmit={handleSubmit}
                className="relative z-10 p-8 md:p-10 space-y-6"
            >
                <div className="text-center mb-8">
                    <h3 className="text-2xl font-bold font-fraunces bg-clip-text text-transparent bg-gradient-to-r from-[#008751] to-[#1a2332]">
                        <T>Partagez votre expérience</T>
                    </h3>
                    <p className="text-gray-500 text-sm mt-2"><T>Rejoignez la communauté du Retour Gagnant</T></p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="space-y-5">
                        <div className="relative group">
                            <User size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-[#008751] transition-colors" />
                            <input
                                type="text"
                                placeholder={t("Votre nom")}
                                aria-label={t("Votre nom")}
                                required
                                value={formData.name}
                                onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                                className="w-full pl-12 pr-4 py-4 rounded-xl border border-gray-200/50 bg-white/50 text-sm placeholder:text-gray-500 focus:outline-none focus:border-[#008751] focus:ring-4 focus:ring-[#008751]/10 transition-all font-medium text-gray-700"
                            />
                        </div>
                        <div className="relative group">
                            <Briefcase size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-[#FCD116] transition-colors" />
                            <input
                                type="text"
                                placeholder={t("Votre rôle (ex: Entrepreneur)")}
                                aria-label={t("Votre rôle (ex: Entrepreneur)")}
                                required
                                value={formData.role}
                                onChange={(e) => setFormData(prev => ({ ...prev, role: e.target.value }))}
                                className="w-full pl-12 pr-4 py-4 rounded-xl border border-gray-200/50 bg-white/50 text-sm placeholder:text-gray-500 focus:outline-none focus:border-[#FCD116] focus:ring-4 focus:ring-[#FCD116]/10 transition-all font-medium text-gray-700"
                            />
                        </div>
                    </div>
                    <div className="space-y-5">
                        <div className="relative group">
                            <MapPin size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-[#E8112D] transition-colors" />
                            <input
                                type="text"
                                placeholder={t("Ville, Pays")}
                                aria-label={t("Ville, Pays")}
                                required
                                value={formData.location}
                                onChange={(e) => setFormData(prev => ({ ...prev, location: e.target.value }))}
                                className="w-full pl-12 pr-4 py-4 rounded-xl border border-gray-200/50 bg-white/50 text-sm placeholder:text-gray-500 focus:outline-none focus:border-[#E8112D] focus:ring-4 focus:ring-[#E8112D]/10 transition-all font-medium text-gray-700"
                            />
                        </div>
                        <select
                            required
                            aria-label={t("Service utilisé")}
                            value={formData.service}
                            onChange={(e) => setFormData(prev => ({ ...prev, service: e.target.value }))}
                            className="w-full px-4 py-4 rounded-xl border border-gray-200/50 bg-white/50 text-sm placeholder:text-gray-500 focus:outline-none focus:border-[#008751] focus:ring-4 focus:ring-[#008751]/10 transition-all text-gray-600 font-medium cursor-pointer"
                        >
                            <option value=""><T>Service utilisé</T></option>
                            <option value="Administratif"><T>Nationalité et passeport</T></option>
                            <option value="Immobilier"><T>Logement</T></option>
                            <option value="Business"><T>Création d&apos;entreprise</T></option>
                            <option value="Culture"><T>Tourisme et culture</T></option>
                            <option value="Construction"><T>Suivi de chantier</T></option>
                            <option value="Investissement"><T>Investissement</T></option>
                        </select>
                    </div>
                </div>
                <div className="flex flex-col md:flex-row gap-5 items-center justify-between p-4 bg-white/40 rounded-2xl border border-white/60">
                    <div className="flex flex-col items-center md:items-start gap-2">
                        <span className="text-xs font-semibold text-gray-500 uppercase tracking-widest"><T>Votre Note</T></span>
                        <div className="flex gap-2">
                            {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                    key={star}
                                    type="button"
                                    onClick={() => setFormData(prev => ({ ...prev, rating: star }))}
                                    aria-label={t("Note de {star} sur 5", { star })}
                                    className="flex h-11 w-11 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#008751] transition-transform hover:scale-110 active:scale-95"
                                >
                                    <Star
                                        size={28}
                                        className={star <= formData.rating ? "text-[#FCD116] fill-[#FCD116] drop-shadow-sm" : "text-gray-300"}
                                    />
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="flex flex-col items-center md:items-end gap-2 w-full md:w-auto">
                        <span className="text-xs font-semibold text-gray-500 uppercase tracking-widest"><T>Votre Photo (Optionnel)</T></span>
                        <input
                            type="file"
                            accept="image/*"
                            aria-label={t("Sélectionner une photo")}
                            ref={fileInputRef}
                            className="hidden"
                            onChange={handlePhotoChange}
                        />
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="flex items-center gap-3 px-5 py-2.5 rounded-xl border border-dashed border-gray-400 hover:border-[#008751] hover:bg-[#008751]/5 transition-all w-full md:w-auto justify-center"
                        >
                            {photo ? (
                                <>
                                    <div className="w-6 h-6 rounded-full overflow-hidden border border-gray-200 relative">
                                        <Image src={URL.createObjectURL(photo)} alt={t("Preview")} fill className="object-cover" />
                                    </div>
                                    <span className="text-sm font-medium text-[#008751] truncate max-w-[120px]">{photo.name}</span>
                                </>
                            ) : (
                                <>
                                    <Camera size={18} className="text-gray-400" />
                                    <span className="text-sm font-medium text-gray-500"><T>Ajouter une photo</T></span>
                                </>
                            )}
                        </button>
                    </div>
                </div>
                <div className="relative group">
                    <MessageSquare size={18} className="absolute left-4 top-5 text-gray-400 group-focus-within:text-[#008751] transition-colors" />
                    <textarea
                        placeholder={t("Racontez-nous votre histoire...")}
                                aria-label={t("Racontez-nous votre histoire...")}
                        required
                        rows={4}
                        value={formData.text}
                        onChange={(e) => setFormData(prev => ({ ...prev, text: e.target.value }))}
                        className="w-full pl-12 pr-4 py-4 rounded-xl border border-gray-200/50 bg-white/50 text-sm placeholder:text-gray-500 focus:outline-none focus:border-[#008751] focus:ring-4 focus:ring-[#008751]/10 transition-all resize-none font-medium text-gray-700"
                    />
                </div>
                <Button
                    type="submit"
                    disabled={isLoading}
                    className="w-full bg-gradient-to-r from-[#008751] to-[#006039] text-white hover:shadow-lg hover:from-[#009b5e] hover:to-[#00754a] rounded-xl h-14 text-lg font-bold shadow-md transition-all disabled:opacity-70 disabled:cursor-not-allowed transform hover:-translate-y-0.5"
                >
                    {isLoading ? (
                        <span className="flex items-center gap-2">
                            <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            {t('Publication en cours...')}
                        </span>
                    ) : (
                        <span className="flex items-center gap-2">
                            <Send size={20} />
                            <T>Envoyer mon avis</T>
                        </span>
                    )}
                </Button>
            </motion.form>
        </div>
    );
}

export default function TestimonialsCarousel() {
    const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
    const [formulaireOuvert, setFormulaireOuvert] = useState(false);

    useEffect(() => {
        const fetchTestimonials = async () => {
            try {
                const res = await fetch('/api/testimonials');
                if (!res.ok) throw new Error('Erreur API');
                const json = await res.json();

                if (json.testimonials && json.testimonials.length > 0) {
                    setTestimonials(json.testimonials);
                }
            } catch {
                // Pas d'avis disponibles : la liste reste masquée.
            }
        };

        fetchTestimonials();
    }, []);


    // Chaque avis une seule fois (audit du 28/11/2026 : 3 avis répétés en
    // 36 cartes sur deux bandeaux automatiques, illisibles sur téléphone).
    // Téléphone : défilement au doigt, une carte entière à la fois ;
    // bureau : grille de 3 colonnes.
    return (
        <section className="py-24 bg-[#fafbfc] relative font-geist">
            <div className="container mx-auto px-4 mb-12">
                <motion.div
                    initial={{ opacity: 0, y: 30 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.7 }}
                    className="text-center relative z-10"
                >
                    <h2 className="text-4xl md:text-6xl font-bold font-fraunces text-[#1a2332] mb-6">
                        <T>Avis de nos</T> <span className="text-[#008751]"><T>clients</T></span>
                    </h2>
                    <p className="text-[#4a5751] text-lg max-w-2xl mx-auto leading-relaxed">
                        <T>Ce que disent les personnes que nous avons accompagnées.</T>
                    </p>
                </motion.div>
            </div>
            {testimonials.length > 0 && <div role="region" tabIndex={0} aria-label="Avis clients" className="mx-auto mb-12 flex max-w-[1200px] snap-x focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#008751] snap-mandatory gap-4 overflow-x-auto scroll-px-4 px-4 pb-4 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-8">
                {testimonials.map((item, i) => (
                    <TestimonialCard key={`${item.name}-${i}`} item={item} />
                ))}
            </div>}
            {/* Formulaire d'avis replié : il doublait la hauteur de la section sur téléphone. */}
            <div className="container mx-auto px-4 max-w-3xl relative z-20">
                {formulaireOuvert ? <SubmissionForm /> : (
                    <div className="text-center">
                        <button
                            type="button"
                            onClick={() => setFormulaireOuvert(true)}
                            className="inline-flex h-12 items-center rounded-full border border-[#0d1a12]/20 px-6 font-geist text-base font-semibold text-[#0d1a12] transition-colors hover:border-[#008751] hover:text-[#008751]"
                        >
                            <T>Partager mon expérience</T>
                        </button>
                    </div>
                )}
            </div>
        </section>
    );
}
