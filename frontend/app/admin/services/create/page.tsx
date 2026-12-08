'use client'

// Création d'un service : formulaire type des panneaux (maquette C validée par Kevin le 08/12).
// Sections titrées à gauche avec une ligne d'explication, aide sous le champ, compteur de
// caractères, aperçu de la carte publique à droite, barre d'actions collée en bas qui
// signale les modifications non enregistrées. Couleurs : les trois du drapeau seulement.
import { useTranslation } from '@/lib/translation';
import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import ImageUploadField from '@/components/ui/ImageUploadField'
import { cn, pluriel } from '@/lib/utils'
import { Bouton, Champ, EnTetePage, Point, classesSaisie } from '@/components/panel/ui'
import { annoncer } from '@/components/panel/Retours'
import { PCroix, PPlus, PRetour } from '@/components/panel/pictos'

interface PricingOption { label: string; price: string }

/** Les trois couleurs du drapeau seulement (direction des panneaux, 08/12). */
const COULEURS = [
    { valeur: '#008751', nom: 'Vert' },
    { valeur: '#FCD116', nom: 'Jaune' },
    { valeur: '#E8112D', nom: 'Rouge' },
]

const ICON_TYPES = [
    { value: 'passport', label: 'Passeport' },
    { value: 'tata', label: 'Immobilier' },
    { value: 'drum', label: 'Business' },
    { value: 'cowrie', label: 'Culture et investissement' },
    { value: 'assin', label: 'Construction' },
    { value: 'shield', label: 'Par défaut' },
]

function slugify(text: string) {
    return text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
}

function Section({ titre, explique, children }: { titre: string; explique?: string; children: React.ReactNode }) {
    return (
        <div className="grid grid-cols-1 gap-4 border-t border-panel-border p-5 first:border-t-0 md:grid-cols-[200px_minmax(0,1fr)] md:gap-6">
            <div>
                <h2 className="text-[15px] font-medium text-panel-heading">{titre}</h2>
                {explique ? <p className="mt-1 text-[13px] text-panel-faint">{explique}</p> : null}
            </div>
            <div className="grid grid-cols-1 gap-4">{children}</div>
        </div>
    )
}

export default function ServiceCreatePage() {
    const { t } = useTranslation();
    const router = useRouter()
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [isOptimizing, setIsOptimizing] = useState(false)

    const [title, setTitle] = useState('')
    const [slug, setSlug] = useState('')
    const [slugManual, setSlugManual] = useState(false)
    const [subtitle, setSubtitle] = useState('')
    const [description, setDescription] = useState('')
    const [color, setColor] = useState('#008751')
    const [iconType, setIconType] = useState('shield')
    const [imageUrl, setImageUrl] = useState('')
    const [priceDisplay, setPriceDisplay] = useState('')
    const [orderIndex, setOrderIndex] = useState(0)
    const [isActive, setIsActive] = useState(true)
    const [features, setFeatures] = useState<string[]>([''])
    const [pricingOptions, setPricingOptions] = useState<PricingOption[]>([{ label: '', price: '' }])

    const modifie = !!(title || slug || subtitle || description || imageUrl || priceDisplay || orderIndex || !isActive
        || color !== '#008751' || iconType !== 'shield' || features.some(f => f.trim()) || pricingOptions.some(o => o.label.trim() || o.price.trim()))

    const handleTitleChange = (v: string) => {
        setTitle(v)
        if (!slugManual) setSlug(slugify(v))
    }

    const addFeature = () => setFeatures(prev => [...prev, ''])
    const removeFeature = (i: number) => setFeatures(prev => prev.filter((_, idx) => idx !== i))
    const updateFeature = (i: number, v: string) => setFeatures(prev => prev.map((f, idx) => idx === i ? v : f))

    const addPricingOption = () => setPricingOptions(prev => [...prev, { label: '', price: '' }])
    const removePricingOption = (i: number) => setPricingOptions(prev => prev.filter((_, idx) => idx !== i))
    const updatePricingOption = (i: number, field: 'label' | 'price', v: string) =>
        setPricingOptions(prev => prev.map((o, idx) => idx === i ? { ...o, [field]: v } : o))

    const handleOptimize = async () => {
        if (!description) return
        setIsOptimizing(true)
        try {
            const res = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    messages: [{
                        role: 'user',
                        content: `Tu es un expert marketing pour Retour Gagnant Bénin. Améliore cette description de service "${title}" pour qu'elle soit percutante, professionnelle et séduisante pour la diaspora béninoise. Garde le même sens mais améliore le style. Réponds uniquement avec la description améliorée, sans introduction.\n\nDescription actuelle:\n${description}`
                    }],
                    context: 'admin'
                }),
            })
            const data = await res.json()
            if (data.reply) setDescription(data.reply)
            else annoncer(t('L’assistant n’a pas répondu. Le texte est inchangé.'), { ton: 'erreur' })
        } catch {
            annoncer(t('L’assistant n’a pas répondu. Le texte est inchangé.'), { ton: 'erreur' })
        } finally {
            setIsOptimizing(false)
        }
    }

    const handleSave = async () => {
        if (!title.trim() || !slug.trim()) {
            setError(t('Le titre et l’adresse de la page sont obligatoires.'))
            return
        }
        setSaving(true)
        setError('')
        try {
            const res = await fetch('/api/admin/services', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title: title.trim(),
                    slug: slug.trim(),
                    subtitle: subtitle.trim(),
                    description: description.trim(),
                    features: features.filter(f => f.trim()),
                    pricing_options: pricingOptions.filter(o => o.label.trim()),
                    color,
                    icon_type: iconType,
                    image_url: imageUrl.trim() || null,
                    price_display: priceDisplay.trim(),
                    order_index: orderIndex,
                    is_active: isActive,
                }),
            })
            const data = await res.json()
            if (!res.ok) {
                setError(data.error || t('Erreur lors de la création'))
                return
            }
            annoncer(t('Service créé'), { detail: title.trim() })
            router.push('/admin/services')
        } catch {
            setError(t('Erreur réseau : veuillez réessayer.'))
        } finally {
            setSaving(false)
        }
    }

    const nbOptions = pricingOptions.filter(o => o.label.trim()).length
    const nbElements = features.filter(f => f.trim()).length

    return (
        <div>
            <Link href="/admin/services" className="mb-3 inline-flex items-center gap-2 text-[13px] text-panel-muted transition-colors hover:text-panel-heading">
                <PRetour /> {t('Services')}
            </Link>
            <EnTetePage titre={t('Nouveau service')} contexte={t('Le service apparaît sur le site dès l’enregistrement s’il est visible.')} />

            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
                <form className="rounded-xl border border-panel-border bg-panel-surface" onSubmit={e => { e.preventDefault(); handleSave() }}>
                    <Section titre={t('Identité')} explique={t('Ce que le visiteur lit d’abord')}>
                        <Champ libelle={t('Titre')} htmlFor="service-titre" erreur={error && !title.trim() ? t('Obligatoire') : undefined}>
                            <input id="service-titre" className={classesSaisie} value={title} onChange={e => handleTitleChange(e.target.value)} placeholder={t('Ex. Création d’entreprise')} />
                        </Champ>
                        <Champ libelle={t('Adresse de la page')} htmlFor="service-adresse" aide={t('Lettres minuscules, chiffres et tirets. Changer l’adresse casse les liens déjà partagés.')}>
                            <div className="flex">
                                <span className="grid place-items-center rounded-l-lg border border-r-0 border-panel-border-strong bg-panel-alt px-3 font-mono text-[13px] text-panel-faint">/services/</span>
                                <input id="service-adresse" className={cn(classesSaisie, 'rounded-l-none font-mono text-[13px]')} value={slug}
                                    onChange={e => { setSlug(e.target.value); setSlugManual(true) }} placeholder="passeport-documents" />
                            </div>
                        </Champ>
                        <Champ libelle={t('Sous-titre')} htmlFor="service-sous-titre" compteur={`${subtitle.length} / 120`}>
                            <input id="service-sous-titre" className={classesSaisie} value={subtitle} maxLength={120} onChange={e => setSubtitle(e.target.value)} placeholder={t('Une phrase qui dit pour qui est ce service')} />
                        </Champ>
                    </Section>

                    <Section titre={t('Description')} explique={t('Le texte de la page du service')}>
                        <Champ libelle={t('Texte')} htmlFor="service-description">
                            <textarea id="service-description" rows={6} className={cn(classesSaisie, 'h-auto min-h-28 resize-y py-2 leading-5')} value={description}
                                onChange={e => setDescription(e.target.value)} />
                        </Champ>
                        <Bouton variante="discret" taille="petit" className="justify-self-start" onClick={handleOptimize} disabled={isOptimizing || !description}>
                            {isOptimizing ? t('Réécriture en cours…') : t('Proposer une réécriture (assistant)')}
                        </Bouton>
                    </Section>

                    <Section titre={t('Ce que nous proposons')} explique={t('Une ligne par élément, dans l’ordre d’affichage')}>
                        <div className="grid grid-cols-1 gap-2">
                            {features.map((f, i) => (
                                <div key={i} className="grid grid-cols-[minmax(0,1fr)_32px] items-center gap-2">
                                    <input className={classesSaisie} value={f} onChange={e => updateFeature(i, e.target.value)} aria-label={t('Élément {n}', { n: i + 1 })} />
                                    {features.length > 1 ? (
                                        <button type="button" onClick={() => removeFeature(i)} aria-label={t('Retirer la ligne {n}', { n: i + 1 })} title={t('Retirer cette ligne')}
                                            className="grid h-8 w-8 place-items-center rounded-lg text-panel-faint transition-colors hover:bg-panel-hover hover:text-panel-heading"><PCroix /></button>
                                    ) : <span />}
                                </div>
                            ))}
                        </div>
                        <Bouton variante="discret" taille="petit" className="justify-self-start" onClick={addFeature}><PPlus /> {t('Ajouter une ligne')}</Bouton>
                    </Section>

                    <Section titre={t('Prix')} explique={t('Affiché seulement sur la page du service')}>
                        <Champ libelle={t('Prix affiché')} htmlFor="service-prix" aide={t('Ex. « Gratuit » ou « À partir de 50 000 FCFA ». Aucun prix n’est inventé : laissez vide s’il n’est pas fixé.')}>
                            <input id="service-prix" className={cn(classesSaisie, 'max-w-[320px]')} value={priceDisplay} onChange={e => setPriceDisplay(e.target.value)} />
                        </Champ>
                        <div className="grid grid-cols-1 gap-2">
                            <span className="text-[13px] font-medium text-panel-heading">{t('Options de prix')}</span>
                            {pricingOptions.map((opt, i) => (
                                <div key={i} className="grid grid-cols-[minmax(0,1fr)_160px_32px] items-center gap-2">
                                    <input className={classesSaisie} value={opt.label} onChange={e => updatePricingOption(i, 'label', e.target.value)} aria-label={t('Nom de l’option {n}', { n: i + 1 })} placeholder={t('Nom de l’option')} />
                                    <input className={cn(classesSaisie, 'font-mono text-[13px]')} value={opt.price} onChange={e => updatePricingOption(i, 'price', e.target.value)} aria-label={t('Prix de l’option {n}', { n: i + 1 })} placeholder={t('Prix')} />
                                    {pricingOptions.length > 1 ? (
                                        <button type="button" onClick={() => removePricingOption(i)} aria-label={t('Retirer l’option {n}', { n: i + 1 })} title={t('Retirer cette option')}
                                            className="grid h-8 w-8 place-items-center rounded-lg text-panel-faint transition-colors hover:bg-panel-hover hover:text-panel-heading"><PCroix /></button>
                                    ) : <span />}
                                </div>
                            ))}
                        </div>
                        <Bouton variante="discret" taille="petit" className="justify-self-start" onClick={addPricingOption}><PPlus /> {t('Ajouter une option de prix')}</Bouton>
                    </Section>

                    <Section titre={t('Apparence')} explique={t('Couleur et image de la carte')}>
                        <div className="grid grid-cols-1 gap-2">
                            <span id="service-couleur" className="text-[13px] font-medium text-panel-heading">{t('Couleur')}</span>
                            <div role="radiogroup" aria-labelledby="service-couleur" className="flex gap-2">
                                {COULEURS.map(c => (
                                    <button key={c.valeur} type="button" role="radio" aria-checked={color.toLowerCase() === c.valeur.toLowerCase()} aria-label={t(c.nom)} title={t(c.nom)}
                                        onClick={() => setColor(c.valeur)}
                                        className={cn('h-8 w-8 rounded-lg border border-panel-border-strong transition-shadow',
                                            color.toLowerCase() === c.valeur.toLowerCase() && 'ring-2 ring-panel-accent ring-offset-2 ring-offset-[var(--panel-surface)]')}
                                        style={{ backgroundColor: c.valeur }} />
                                ))}
                            </div>
                            <span className="text-xs text-panel-faint">{t('Les trois couleurs du drapeau seulement.')}</span>
                        </div>
                        <Champ libelle={t('Pictogramme')} htmlFor="service-picto">
                            <select id="service-picto" value={iconType} onChange={e => setIconType(e.target.value)} className={cn(classesSaisie, 'max-w-[320px] py-0')}>
                                {ICON_TYPES.map(o => <option key={o.value} value={o.value}>{t(o.label)}</option>)}
                            </select>
                        </Champ>
                        {/* Téléversement depuis l'appareil ; coller une adresse reste possible. */}
                        <ImageUploadField
                            label={t('Image du service')}
                            value={imageUrl}
                            onChange={setImageUrl}
                            dossier="services"
                            gabarit="photo"
                            aide={t('Glissez l’image du service, ou choisissez un fichier. JPG, PNG, WebP, 8 Mo au plus.')}
                        />
                    </Section>

                    <Section titre={t('Publication')}>
                        <div className="flex items-center justify-between gap-4">
                            <span>
                                <span className="block font-medium text-panel-heading">{t('Visible sur le site')}</span>
                                <span className="block text-xs text-panel-faint">{t('Décocher retire le service de la liste et de son adresse')}</span>
                            </span>
                            <button type="button" role="switch" aria-checked={isActive} aria-label={t('Visible sur le site')} onClick={() => setIsActive(!isActive)}
                                className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors', isActive ? 'bg-panel-action' : 'bg-panel-border-strong')}>
                                <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-panel-surface transition-transform', isActive ? 'translate-x-[18px]' : 'translate-x-0.5')} />
                            </button>
                        </div>
                        <Champ libelle={t('Position dans la liste')} htmlFor="service-ordre">
                            <input id="service-ordre" type="number" min={0} value={orderIndex} onChange={e => setOrderIndex(Number(e.target.value))}
                                className={cn(classesSaisie, 'max-w-[96px] font-mono')} />
                        </Champ>
                    </Section>
                </form>

                <aside aria-label={t('Aperçu')} className="grid grid-cols-1 gap-3 lg:sticky lg:top-6">
                    <div className="flex justify-between text-[13px] text-panel-faint">
                        <span>{t('Aperçu sur le site')}</span><span>{t('carte de la liste des services')}</span>
                    </div>
                    {/* La carte telle que le visiteur la voit (fond blanc du site public). */}
                    <div className="rounded-xl border border-[rgba(13,26,18,.08)] bg-[#ffffff] p-6 text-[#0d1a12]">
                        {imageUrl ? <Image src={imageUrl} alt="" width={56} height={56} unoptimized className="h-14 w-14 object-contain" /> : <span className="block h-1 w-8 rounded-full" style={{ backgroundColor: color }} />}
                        <h3 className="mt-4 text-xl font-medium leading-[26px]">{title || t('Titre du service')}</h3>
                        <p className="mt-2 text-[#3d4a42]">{subtitle || t('Sous-titre')}</p>
                        {priceDisplay ? <p className="mt-4 font-medium text-[#00703f]">{priceDisplay}</p> : null}
                    </div>
                    <p className="text-xs text-panel-faint">
                        {t(pluriel(nbElements, '{n} élément', '{n} éléments'), { n: nbElements })}, {t(pluriel(nbOptions, '{n} option de prix', '{n} options de prix'), { n: nbOptions })}
                    </p>
                </aside>
            </div>

            {/* Barre d'actions collée en bas : signale les modifications non enregistrées. */}
            <div className="sticky bottom-0 z-10 -mx-4 mt-6 flex flex-wrap items-center gap-2 border-t border-panel-border-strong bg-panel-bg px-4 py-3 md:-mx-6 md:px-6 lg:-mx-8 lg:px-8">
                <span className="mr-auto inline-flex items-center gap-2 text-sm text-panel-muted" role="status">
                    {error ? <><Point etat="retard" /> {error}</> : modifie ? <><Point etat="attente" /> {t('Modifications non enregistrées')}</> : <><Point etat="neutre" /> {t('Formulaire vide')}</>}
                </span>
                <Link href="/admin/services" className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium text-panel-muted transition-colors hover:bg-panel-hover hover:text-panel-heading">{t('Annuler')}</Link>
                <Bouton variante="principal" onClick={handleSave} disabled={saving || !title || !slug}>{saving ? t('Enregistrement…') : t('Enregistrer')}</Bouton>
            </div>
        </div>
    )
}
