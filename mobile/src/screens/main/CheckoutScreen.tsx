/* Commande boutique (ge-boutique-commande.html). Formulaire de COMMANDE : le bouton « Payer » reste actif,
   les erreurs s'écrivent sous les champs APRÈS une tentative. Le pays choisi déduit la zone de livraison
   (France → Europe) : jamais de second choix. Un article se retire du panier. Montants : devis du serveur
   (livraison par zone, TVA, coupon). Paiement (21/12) : la commande `pending` est créée par le SERVEUR avant
   le widget (POST /api/mobile/orders { a_payer } → { order_id, amount_xof }), le widget porte data.order_id,
   puis /api/checkout/verify sur cette commande (lib/paiement-suivi). Si l'app perd la confirmation, le
   webhook Kkiapay du site la solde ; stock et expédition sont faits une fois, côté serveur. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { RouteProp } from '@react-navigation/native'
import KkiapayModal from '../../components/KkiapayModal'
import { Bouton, BoutonRond } from '../../components/g/Bouton'
import { Champ } from '../../components/g/Champ'
import { ChampListe } from '../../components/g/ChampListe'
import { Entete } from '../../components/g/Entete'
import { EtatVide } from '../../components/g/Etats'
import type { LigneMontant } from '../../components/g/FeuillePaiement'
import { LigneCompte } from '../../components/g/FicheService'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { useAuth } from '../../contexts/AuthContext'
import { useCart } from '../../contexts/CartContext'
import { useLang } from '../../contexts/LangContext'
import { authHeaders } from '../../config/api'
import { couleurs, espace, texte } from '../../config/theme'
import { phraseConversion } from '../../lib/conversion'
import { toast } from '../../lib/feedback'
import { issueAffichee, usePaiementSuivi, type PaiementSuivi } from '../../lib/paiement-suivi'
import { BlocPaiementSuivi } from '../../components/g/BlocPaiementSuivi'

/* Verrou du panier : un paiement en vérification interdit d'en lancer un second. */
const CIBLE_BOUTIQUE = 'boutique'
import { CODE_COMPTE_SANS_EMAIL, TITRE_COMPTE_SANS_EMAIL, fetchWithTimeout, phraseRefus } from '../../lib/fetch'
import { formaterFcfa } from '../../lib/montant'
import { LIBELLE_ZONE, PAYS_LIVRAISON, zoneDuPays } from '../../lib/zone-livraison'
import { allerOnglet } from '../../navigation/aller'
import type { RootStackParamList } from '../../navigation/AppNavigator'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

type Nav = NativeStackNavigationProp<RootStackParamList, 'Checkout'>
type Route = RouteProp<RootStackParamList, 'Checkout'>

interface SavedShipping {
    name: string; phone: string; email: string
    address: string; city: string; postal: string; country: string; notes: string
}
const EMPTY_SHIPPING: SavedShipping = { name: '', phone: '', email: '', address: '', city: '', postal: '', country: '', notes: '' }

/** Total calculé par POST /api/mobile/orders { devis: true }. */
interface Devis {
    sous_total_ht: number; remise: number; coupon_id: string | null; coupon_erreur: string | null
    tva: number; tva_label: string; zone: string; frais_livraison: number
    zones: Record<string, number>; total: number
}

export default function CheckoutScreen({ navigation, route }: { navigation: Nav; route: Route }) {
    const insets = useSafeAreaInsets()
    const { t } = useLang()
    const { profile } = useAuth()
    const { removeFromCart, clearItem, addToCart } = useCart()

    const [cart, setCart] = useState(route.params.cart)
    const [showPayment, setShowPayment] = useState(false)
    const { suivi, relire, rafraichir, confirme, conclure, enCours } = usePaiementSuivi(profile?.id, CIBLE_BOUTIQUE)
    /* La barre du bas grandit avec le bloc « en vérification » : le contenu garde sa hauteur mesurée. */
    const [hauteurBarre, setHauteurBarre] = useState(140)
    /* Seules les pièces de la commande payée quittent le panier : ce qui a été ajouté depuis y reste. */
    const pieces = useMemo(() => cart.map(c => ({ id: c.product.id, quantite: c.quantity })), [cart])
    const retirerPayees = useCallback((payees: NonNullable<PaiementSuivi['pieces']>) => {
        for (const p of payees) for (let i = 0; i < p.quantite; i++) removeFromCart(p.id)
        setCart(prev => prev
            .map(c => ({ ...c, quantity: c.quantity - (payees.find(p => p.id === c.product.id)?.quantite ?? 0) }))
            .filter(c => c.quantity > 0))
    }, [removeFromCart])
    /* Paiement confirmé à la relecture (webhook, app fermée avant la fin) : une seule fois par paiement. */
    const traite = useRef<PaiementSuivi | null>(null)
    useEffect(() => {
        if (!confirme || traite.current === confirme) return
        traite.current = confirme
        retirerPayees(confirme.pieces ?? [])
        toast(t('Paiement confirmé'), t('Votre commande est enregistrée. Suivez-la dans Mes commandes.'), 'success')
    }, [confirme, retirerPayees, t])
    const [form, setForm] = useState<SavedShipping>(EMPTY_SHIPPING)
    const [tentative, setTentative] = useState(false)

    const zone = zoneDuPays(form.country)
    const [devis, setDevis] = useState<Devis | null>(null)
    const [devisEnCours, setDevisEnCours] = useState(false)
    const [devisErreur, setDevisErreur] = useState<string | null>(null)
    const [coupon, setCoupon] = useState<{ id: string; code: string } | null>(null)
    const [couponSaisi, setCouponSaisi] = useState('')
    const [couponEnCours, setCouponEnCours] = useState(false)
    const [couponErreur, setCouponErreur] = useState<string | null>(null)

    const cartItemsPayload = useMemo(() => cart.map(c => ({
        product_id: c.product.id,
        title: c.product.title,
        quantity: c.quantity,
        unit_price: c.product.sale_price && c.product.sale_price < c.product.price ? c.product.sale_price : c.product.price,
    })), [cart])

    /* Le montant payé est celui du SERVEUR : livraison par zone, TVA et coupon y sont calculés comme sur le site. */
    useEffect(() => {
        if (!zone || cart.length === 0) { setDevis(null); setDevisErreur(null); return }
        let vivant = true
        setDevisEnCours(true)
        setDevisErreur(null)
        ;(async () => {
            try {
                const res = await fetchWithTimeout(`${API_BASE}/api/mobile/orders`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                    timeoutMs: 15000,
                    body: JSON.stringify({
                        devis: true, cart_items: cartItemsPayload, coupon_id: coupon?.id || null,
                        shipping: { zone, country: zone === 'benin' ? 'Bénin' : null },
                    }),
                })
                const data = await res.json().catch(() => ({}))
                if (!vivant) return
                if (!res.ok || typeof data?.total !== 'number') {
                    setDevis(null)
                    if (__DEV__) console.warn('[Checkout] total', res.status, data?.error)
                    setDevisErreur(phraseRefus(res.status, data?.code) ?? 'Le total n’a pas pu être calculé. Réessayez.')
                    return
                }
                setDevis(data as Devis)
                if (coupon && !data.coupon_id) { setCoupon(null); setCouponErreur(data.coupon_erreur || 'Code invalide') }
            } catch {
                if (vivant) { setDevis(null); setDevisErreur('Connexion impossible : le total n’a pas pu être calculé. Réessayez.') }
            } finally {
                if (vivant) setDevisEnCours(false)
            }
        })()
        return () => { vivant = false }
    }, [zone, coupon, cartItemsPayload, cart.length])

    /* Retrait réversible : barre d'information « Pièce retirée » avec « Annuler » (8 s). */
    const retirer = (productId: string) => {
        const ligne = cart.find(c => c.product.id === productId)
        clearItem(productId)
        setCart(prev => prev.filter(c => c.product.id !== productId))
        if (!ligne) return
        toast(t('Pièce retirée'), ligne.product.title, 'neutral', {
            libelle: t('Annuler'),
            onPress: () => { addToCart(ligne.product, ligne.quantity); setCart(prev => (prev.some(c => c.product.id === productId) ? prev : [...prev, ligne])) },
        })
    }

    const appliquerCoupon = async () => {
        const code = couponSaisi.trim().toUpperCase()
        if (!code || couponEnCours) return
        setCouponErreur(null)
        setCouponEnCours(true)
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/coupons/validate`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, timeoutMs: 12000,
                body: JSON.stringify({ code, order_amount: devis?.sous_total_ht ?? 0 }),
            })
            const data = await res.json().catch(() => ({}))
            if (data?.valid && data.id) { setCoupon({ id: String(data.id), code: String(data.code || code) }); setCouponSaisi('') }
            else {
                if (__DEV__) console.warn('[Checkout] coupon', res.status, data?.error)
                setCouponErreur('Code invalide')
            }
        } catch { setCouponErreur('Vérification impossible. Réessayez.') }
        finally { setCouponEnCours(false) }
    }

    /* Seul le compte préremplit (nom, e-mail, téléphone, ville, pays) : rien d'autre n'est deviné. */
    useEffect(() => {
        if (profile) {
            setForm(f => ({
                ...f,
                name: `${profile.prenom || ''} ${profile.nom || ''}`.trim(),
                phone: profile.phone || '',
                email: profile.email || '',
                city: profile.ville || '',
                country: profile.pays || '',
            }))
        }
    }, [profile])

    const set = (key: keyof SavedShipping) => (v: string) => setForm(f => ({ ...f, [key]: v }))
    /* Connecté : ligne de compte ; l'e-mail du compte fait foi côté serveur, il n'est jamais un champ libre.
       Seul un nom absent du compte se saisit. */
    const compteConnu = !!profile?.email
    const nomConnu = !!profile && !!`${profile.prenom || ''}${profile.nom || ''}`.trim()

    /* Erreurs par champ, lues seulement après une tentative de paiement. */
    const erreurs = useMemo(() => {
        const e: Partial<Record<keyof SavedShipping, string>> = {}
        if (!form.name.trim()) e.name = t('Renseignez votre nom complet.')
        if (!form.phone.trim() || form.phone.replace(/\D/g, '').length < 8) e.phone = t('Numéro de téléphone invalide.')
        if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = t('E-mail invalide.')
        if (!form.country.trim()) e.country = t('Choisissez le pays de livraison.')
        if (!form.address.trim()) e.address = t("Renseignez l’adresse de livraison.")
        if (!form.postal.trim()) e.postal = t('Renseignez le code postal.')
        if (!form.city.trim()) e.city = t('Renseignez la ville.')
        return e
    }, [form, t])
    const err = (k: keyof SavedShipping) => (tentative ? erreurs[k] : undefined)

    const handlePay = () => {
        /* Compte exigé AVANT l'encaissement : sinon l'argent serait pris et la commande jamais créée. */
        if (!profile) { toast(t('Compte requis'), t('Veuillez vous connecter pour finaliser votre commande.')); return }
        if (showPayment || suivi) return
        setTentative(true)
        if (Object.keys(erreurs).length > 0) return
        if (!devis || devisEnCours) {
            toast(t('Total en cours de calcul'), devisErreur ? t(devisErreur) : t('Patientez un instant, puis réessayez.'))
            return
        }
        setShowPayment(true)
    }

    /* Commande créée par le serveur pour l'ouverture en cours du widget : { order_id, montant XOF serveur }. */
    const commandeRef = useRef<{ orderId: string; xof: number } | null>(null)

    /* Avant le widget : commande `pending` au total SERVEUR (prix, livraison, TVA, coupon relus en base).
       Rend le montant à encaisser et la commande, ou null : pas de paiement. Une commande par ouverture :
       panier, coupon et adresse peuvent changer entre deux essais. */
    const avantPaiement = async (): Promise<{ montant: number; orderId: string } | null> => {
        if (!profile || suivi) return null
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/orders`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                timeoutMs: 20000,
                body: JSON.stringify({
                    a_payer: true,
                    customer_name: form.name.trim(),
                    customer_phone: form.phone.trim(),
                    cart_items: cartItemsPayload,
                    coupon_id: coupon?.id || null,
                    shipping: {
                        zone, address: form.address.trim(), city: form.city.trim(), postal: form.postal.trim() || null,
                        country: form.country.trim(), notes: form.notes.trim() || null,
                    },
                }),
            })
            const data = await res.json().catch(() => ({}))
            const xof = Number(data?.amount_xof)
            if (!res.ok || typeof data?.order_id !== 'string' || !Number.isFinite(xof) || xof <= 0) {
                if (__DEV__) console.warn('[Checkout] commande refusée', res.status, data?.error)
                if (data?.code === 'COUPON_INVALIDE') { setCoupon(null); setCouponErreur('Code invalide') }
                const refus = phraseRefus(res.status, data?.code)
                toast(t(data?.code === CODE_COMPTE_SANS_EMAIL ? TITRE_COMPTE_SANS_EMAIL : 'Commande impossible'),
                    t(refus ?? (data?.code === 'COUPON_INVALIDE' ? 'Ce code promo n’est plus valable. Le total a été recalculé sans lui.' : 'Le montant à régler n’a pas pu être confirmé. Réessayez dans un instant.')))
                return null
            }
            commandeRef.current = { orderId: data.order_id, xof }
            return { montant: xof, orderId: data.order_id }
        } catch {
            toast(t('Erreur réseau'), t('Vérifiez votre connexion et réessayez.'))
            return null
        }
    }

    /* Widget fermé sans paiement lancé : la commande en attente est abandonnée (aucun débit possible). */
    const abandonnerCommande = async () => {
        const c = commandeRef.current
        commandeRef.current = null
        if (!c) return
        try {
            await fetchWithTimeout(`${API_BASE}/api/checkout/cancel`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                timeoutMs: 12000,
                body: JSON.stringify({ order_id: c.orderId }),
            })
        } catch { /* la commande restera « pending », sans effet sur le stock */ }
    }

    /* Après le succès du widget : verrou « en vérification » posé, puis /api/checkout/verify sur la commande
       du serveur. La commande n'est jamais annulée après un paiement : sans confirmation, « Actualiser »
       relit le serveur, et le webhook la solde de son côté. */
    const surTransaction = async (txId: string) => {
        setShowPayment(false)
        const c = commandeRef.current
        if (!profile || !c) return
        const issue = await conclure({ order_id: c.orderId, transaction_id: txId, service: 'Boutique', pieces })
        commandeRef.current = null
        if (issue.etat === 'paye') {
            retirerPayees(pieces)
            /* `replace` : le retour arrière ne doit pas ramener sur un paiement au panier encore rempli. */
            navigation.replace('OrderConfirmation', { orderId: c.orderId, transactionId: txId, montant: c.xof, pieces: pieces.reduce((n, x) => n + x.quantite, 0) })
            return
        }
        /* En attente ou à régulariser : le bloc de la barre le dit déjà. */
        if (issue.etat === 'nouvel_essai' || issue.phrase) {
            const vu = issueAffichee(issue, txId)
            toast(t(vu.titre ?? 'Paiement non confirmé'), `${vu.phrases.map(x => t(x)).join(' ')} ${t('Référence')} : ${txId || c.orderId}`, 'warning')
        }
    }

    const prixUnitaire = (c: (typeof cart)[number]) => (c.product.sale_price && c.product.sale_price < c.product.price ? c.product.sale_price : c.product.price)
    const lignes: LigneMontant[] = devis ? [
        ...cart.map(c => ({ libelle: `${c.product.title}${c.quantity > 1 ? ` × ${c.quantity}` : ''}`, montant: prixUnitaire(c) * c.quantity })),
        ...(devis.frais_livraison > 0 ? [{ libelle: t('Livraison'), montant: devis.frais_livraison }] : []),
        ...(devis.remise > 0 ? [{ libelle: t('Remise'), montant: -devis.remise }] : []),
    ] : []

    if (cart.length === 0) {
        return (
            <View style={styles.ecran}>
                <Entete mode="poussee" titre={t('Commande')} onRetour={navigation.goBack} />
                <EtatVide picto="sac" titre={t('Votre panier est vide')} phrase={t('Ajoutez une pièce depuis la boutique pour la commander.')} action={t('Voir la boutique')} onAction={() => allerOnglet(navigation, 'Home')} />
            </View>
        )
    }

    return (
        <KeyboardAvoidingView style={styles.ecran} behavior="padding">
            <Entete mode="poussee" titre={t('Commande')} onRetour={navigation.goBack} />
            <ScrollView contentContainerStyle={{ paddingBottom: hauteurBarre + espace.e4 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Section titre={t('Votre panier')}>
                    <Groupe>
                        {cart.map(c => (
                            <Ligne
                                key={c.product.id}
                                type="valeur"
                                titre={c.product.title}
                                sous={c.quantity > 1 ? `${t('Quantité')} ${c.quantity}` : undefined}
                                valeur={formaterFcfa(prixUnitaire(c) * c.quantity) ?? undefined}
                                droite={<BoutonRond picto="croix" libelle={`${t('Retirer')} ${c.product.title}`} onPress={() => retirer(c.product.id)} />}
                            />
                        ))}
                    </Groupe>
                </Section>

                <Section titre={t('Livraison')} pied={zone ? `${t('Zone de livraison')} : ${t(LIBELLE_ZONE[zone])}` : undefined}>
                    <View style={styles.champs}>
                        {/* Ce que le compte connaît tient dans la ligne de compte (ge-commande) ; seul ce qui manque se saisit. */}
                        {compteConnu ? <LigneCompte onModifier={() => navigation.navigate('EditProfil')} /> : null}
                        {!nomConnu ? <Champ libelle={t('Nom complet')} value={form.name} onChangeText={set('name')} autoComplete="name" erreur={err('name')} /> : null}
                        {!compteConnu ? <Champ libelle={t('E-mail (facultatif)')} value={form.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" erreur={err('email')} /> : null}
                        {!profile?.phone ? <Champ libelle={t('Téléphone ou WhatsApp')} value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" erreur={err('phone')} /> : null}
                        <ChampListe libelle={t('Pays')} valeur={form.country} options={PAYS_LIVRAISON} onChoisir={set('country')} erreur={err('country')} />
                        <Champ libelle={t('Adresse')} value={form.address} onChangeText={set('address')} autoComplete="street-address" erreur={err('address')} />
                        <View style={styles.rangee}>
                            <View style={styles.codePostal}><Champ libelle={t('Code postal')} value={form.postal} onChangeText={set('postal')} autoComplete="postal-code" erreur={err('postal')} /></View>
                            <View style={styles.flex}><Champ libelle={t('Ville')} value={form.city} onChangeText={set('city')} erreur={err('city')} /></View>
                        </View>
                        <Champ libelle={t('Précisions pour le livreur (facultatif)')} value={form.notes} onChangeText={set('notes')} multiline />
                    </View>
                </Section>

                <Section titre={t('Code promo')}>
                    {coupon ? (
                        <Groupe>
                            <Ligne titre={coupon.code} sous={t('Code appliqué')} droite={<BoutonRond picto="croix" libelle={t('Retirer le code')} onPress={() => setCoupon(null)} />} type="valeur" />
                        </Groupe>
                    ) : (
                        <View style={styles.champs}>
                            <Champ
                                libelle={t('Code promo (facultatif)')}
                                value={couponSaisi}
                                onChangeText={setCouponSaisi}
                                autoCapitalize="characters"
                                onSubmitEditing={() => void appliquerCoupon()}
                                returnKeyType="done"
                                erreur={couponErreur ? t(couponErreur) : undefined}
                                fin={couponSaisi.trim() ? <Bouton libelle={t('Appliquer')} variante="texte" onPress={() => void appliquerCoupon()} chargement={couponEnCours} /> : undefined}
                            />
                        </View>
                    )}
                </Section>

                <Section titre={t('Récapitulatif')} pied={!zone ? t('Choisissez le pays de livraison pour voir le total.') : devisErreur ? t(devisErreur) : undefined}>
                    <Groupe>
                        {devis ? [
                            <Ligne key="s" type="valeur" titre={t('Sous-total')} valeur={formaterFcfa(devis.sous_total_ht) ?? ''} />,
                            ...(devis.remise > 0 ? [<Ligne key="r" type="valeur" titre={t('Remise')} valeur={`− ${formaterFcfa(devis.remise)}`} />] : []),
                            <Ligne key="l" type="valeur" titre={t('Livraison')} valeur={devis.frais_livraison > 0 ? formaterFcfa(devis.frais_livraison) ?? '' : t('Offerte')} />,
                            ...(devis.tva > 0 ? [<Ligne key="v" type="valeur" titre={devis.tva_label || t('TVA')} valeur={formaterFcfa(devis.tva) ?? ''} />] : []),
                            <Ligne key="t" type="valeur" titre={t('Total')} valeur={formaterFcfa(devis.total) ?? ''} />,
                        ] : <Ligne type="valeur" titre={devisEnCours ? t('Calcul du total…') : t('Total')} valeur={devisEnCours ? '' : '—'} />}
                    </Groupe>
                </Section>
            </ScrollView>

            {/* `key` : sans elle, React recycle une vue de l'écran de chargement et `onLayout` n'est pas rappelé. */}
            <View key="barre" onLayout={e => setHauteurBarre(e.nativeEvent.layout.height)} style={[styles.barre, { paddingBottom: Math.max(insets.bottom, espace.e3) + espace.e2 }]}>
                {suivi ? <BlocPaiementSuivi suivi={suivi} onActualiser={relire} enCours={enCours} /> : <Bouton
                    libelle={devis ? `${t('Payer')} ${formaterFcfa(devis.total)}` : t('Payer')}
                    plein
                    onPress={handlePay}
                />}
                {tentative && Object.keys(erreurs).length > 0 ? (
                    <Text style={[texte.note, styles.note]}>{t('Complétez les champs signalés pour payer.')}</Text>
                ) : null}
            </View>

            <KkiapayModal
                visible={showPayment}
                amount={String(devis?.total ?? 0)}
                serviceName={t('Boutique')}
                lignes={lignes}
                conversion={phraseConversion(devis?.total, t)}
                cible={CIBLE_BOUTIQUE}
                avantPaiement={avantPaiement}
                onClose={() => setShowPayment(false)}
                pieces={pieces}
                onTransaction={surTransaction}
                onCancel={(initie) => {
                    /* Paiement lancé puis fenêtre fermée : KkiapayModal a posé le verrou sur la commande (le webhook
                       peut encore la solder), rien n'est annulé. Rien de lancé : la commande est abandonnée. */
                    if (initie) { commandeRef.current = null; rafraichir() } else void abandonnerCommande()
                }}
            />
        </KeyboardAvoidingView>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    champs: { gap: espace.e4, paddingTop: espace.e2 },
    rangee: { flexDirection: 'row', gap: espace.e3 },
    codePostal: { width: 130 },
    flex: { flex: 1 },
    barre: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: espace.marge, paddingTop: espace.e3, backgroundColor: couleurs.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: couleurs.filet },
    note: { color: couleurs.erreurTexte, textAlign: 'center', marginTop: espace.e2 },
})
