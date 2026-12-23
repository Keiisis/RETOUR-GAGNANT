/* Fiche produit (carte-g n° 38, ge-produit.html) : galerie plein cadre en tête (compteur
   « 1 sur 2 » sur verre), contenu en feuille blanche qui chevauche la photo, ronds de verre
   seulement sur la photo (retour, partager, panier avec compteur à l'encre). L'action
   « Ajouter au panier » est collée au pouce avec le prix ; après l'ajout, un bandeau d'état
   non bloquant (2,5 s) et la barre devient « Dans le panier » + « Voir le panier ».
   Données de la base (nom, matière, prix, stock, photos, description), aucune inventée. */
import React, { useEffect, useRef, useState } from 'react'
import { Image, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { RouteProp } from '@react-navigation/native'
import { PastilleCompte } from '../../components/g/Badge'
import { Bouton, BoutonRond } from '../../components/g/Bouton'
import { BarreCouverture, FondCouverture, useCouverture } from '../../components/g/Couverture'
import { Picto } from '../../components/g/Picto'
import { useCart } from '../../contexts/CartContext'
import { useLang } from '../../contexts/LangContext'
import { couleurs, espace, rayons, remplir, texte } from '../../config/theme'
import { descriptionPiece, matierePiece, nomPiece, prixUnitaire } from '../../lib/boutique'
import { formaterEuros } from '../../lib/conversion'
import { formaterFcfa } from '../../lib/montant'
import type { RootStackParamList } from '../../navigation/AppNavigator'

type Nav = NativeStackNavigationProp<RootStackParamList, 'ProductDetail'>
type Route = RouteProp<RootStackParamList, 'ProductDetail'>

export default function ProductDetailScreen({ navigation, route }: { navigation: Nav; route: Route }) {
    const { product: p } = route.params
    const { t } = useLang()
    const insets = useSafeAreaInsets()
    const { width } = useWindowDimensions()
    const { cart, addToCart, cartCount, cartTotal } = useCart()
    const [page, setPage] = useState(0)
    const [bandeau, setBandeau] = useState(false)
    const [quantite, setQuantite] = useState(1)
    const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null)
    useEffect(() => () => { if (minuterie.current) clearTimeout(minuterie.current) }, [])

    const nom = nomPiece(p)
    const images = (p.images ?? []).filter(Boolean)
    const prix = prixUnitaire(p)
    const prixTexte = formaterFcfa(prix) ?? t('Prix indisponible')
    const euros = formaterEuros(prix)
    const pris = cart.some(c => c.product.id === p.id)
    const epuise = p.stock <= 0
    const hPhoto = Math.round(width * 1.1)
    const couv = useCouverture(hPhoto)
    const stock = epuise ? t('Épuisée') : p.stock === 1 ? t('Pièce unique, 1 en stock') : `${p.stock} ${t('en stock')}`
    const pieces = (n: number) => `${n} ${n > 1 ? t('pièces') : t('pièce')}`
    const matiere = matierePiece(p)
    const description = descriptionPiece(p)

    const ajouter = () => {
        addToCart(p, quantite)
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
        setBandeau(true)
        if (minuterie.current) clearTimeout(minuterie.current)
        minuterie.current = setTimeout(() => setBandeau(false), 2500)
    }

    const partager = () => {
        Share.share({ message: `${nom}, ${prixTexte}. ${t('Boutique Retour Gagnant Bénin')}` }).catch(() => {})
    }
    const voirPanier = () => navigation.navigate('Checkout', { cart, total: cartTotal })

    return (
        <View style={styles.ecran}>
            <Animated.ScrollView onScroll={couv.onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: 120 + insets.bottom }} showsVerticalScrollIndicator={false}>
                <View style={{ height: hPhoto, overflow: 'hidden', backgroundColor: couleurs.surfaceVariante }}>
                    <FondCouverture couv={couv}>
                    {images.length > 0 ? (
                        <ScrollView
                            horizontal
                            pagingEnabled
                            showsHorizontalScrollIndicator={false}
                            onMomentumScrollEnd={e => {
                                const i = Math.round(e.nativeEvent.contentOffset.x / width)
                                if (i !== page) { setPage(i); Haptics.selectionAsync().catch(() => {}) }
                            }}
                            accessibilityLabel={`${t('Photos de')} ${nom}`}
                        >
                            {images.map((u, i) => (
                                <Image key={u} source={{ uri: u }} style={{ width, height: hPhoto }} resizeMode="cover" accessibilityLabel={`${nom}, ${t('photo')} ${i + 1} ${t('sur')} ${images.length}`} />
                            ))}
                        </ScrollView>
                    ) : (
                        <View style={styles.sansPhoto}><Picto name="image" size={40} color={couleurs.texte2} /></View>
                    )}
                    </FondCouverture>
                    {images.length > 1 ? (
                        <View style={styles.compteur}><Text style={[texte.etiquette, styles.surEncre]}>{page + 1} {t('sur')} {images.length}</Text></View>
                    ) : null}
                </View>

                <View style={styles.feuille}>
                    <Text style={[texte.titreFort, styles.encre]} accessibilityRole="header">{nom}</Text>
                    {matiere ? <Text style={[texte.sous, styles.gris]}>{matiere}</Text> : null}
                    <View style={styles.prix}>
                        <Text style={[texte.titre, styles.encre]}>{prixTexte}</Text>
                        {euros ? <Text style={[texte.sous, styles.gris]}>{t('soit')} {euros}</Text> : null}
                    </View>
                    <Text style={[texte.sous, epuise ? styles.erreur : styles.gris]}>{stock}</Text>
                    {p.stock > 1 && !pris ? (
                        <View style={styles.quantite}>
                            <Text style={[texte.corpsFort, styles.encre, styles.flex]}>{t('Quantité')}</Text>
                            <BoutonRond picto="moins" libelle={t('Une pièce de moins')} onPress={() => setQuantite(q => Math.max(1, q - 1))} />
                            <Text style={[texte.corpsFort, styles.encre, styles.nombre]} accessibilityLiveRegion="polite">{quantite}</Text>
                            <BoutonRond picto="plus" libelle={t('Une pièce de plus')} onPress={() => setQuantite(q => Math.min(p.stock, q + 1))} />
                        </View>
                    ) : null}
                    {images.length > 1 ? (
                        <View style={styles.vignettes}>
                            {images.map((u, i) => (
                                <View key={u} style={[styles.vignette, i === page && styles.vignetteActive]}>
                                    <Image source={{ uri: u }} style={remplir} resizeMode="cover" accessible={false} />
                                </View>
                            ))}
                        </View>
                    ) : null}
                    {description ? (
                        <View style={styles.section}>
                            <Text style={[texte.titreSection, styles.encre]} accessibilityRole="header">{t('Description détaillée')}</Text>
                            <Text style={[texte.corps, styles.encre]}>{description}</Text>
                        </View>
                    ) : null}
                    <Text style={[texte.note, styles.gris]}>{t('Frais de livraison selon la zone, calculés à la commande.')}</Text>
                </View>
            </Animated.ScrollView>

            <BarreCouverture
                couv={couv}
                titre={nom}
                onRetour={navigation.goBack}
                droite={surPhoto => (
                    <>
                        <BoutonRond picto="partager" libelle={t('Partager')} onPress={partager} surPhoto={surPhoto} />
                        <View>
                            <BoutonRond
                                picto="sac"
                                libelle={`${t('Panier')}, ${pieces(cartCount)}`}
                                onPress={() => (cartCount > 0 ? voirPanier() : navigation.goBack())}
                                surPhoto={surPhoto}
                            />
                            <View style={styles.pastille}><PastilleCompte valeur={cartCount} /></View>
                        </View>
                    </>
                )}
            />

            {bandeau ? (
                <View style={[styles.bandeau, { top: insets.top + 64 }]} accessibilityRole="alert" accessibilityLiveRegion="polite">
                    <Picto name="coche" size={18} color={couleurs.vertSurEncre} strokeWidth={2.2} />
                    <Text style={[texte.sous, styles.surEncre, styles.flex]} numberOfLines={2}>{t('Ajouté au panier')} : {nom}</Text>
                </View>
            ) : null}

            <View style={[styles.barre, { paddingBottom: Math.max(insets.bottom, espace.e3) + espace.e2 }]}>
                {pris ? (
                    <View style={styles.flex} accessible accessibilityLabel={`${t('Dans le panier')}, ${pieces(cartCount)}, ${formaterFcfa(cartTotal)}`}>
                        <Text style={[texte.corpsFort, styles.encre]}>{t('Dans le panier')}</Text>
                        <Text style={[texte.note, styles.gris]}>{pieces(cartCount)}, {formaterFcfa(cartTotal)}</Text>
                    </View>
                ) : (
                    <View style={styles.flex}>
                        <Text style={[texte.corpsFort, styles.encre]}>{quantite > 1 ? formaterFcfa(prix * quantite) : prixTexte}</Text>
                        <Text style={[texte.note, styles.gris]}>{epuise ? t('Cette pièce a déjà trouvé preneur.') : t('Livraison selon la zone')}</Text>
                    </View>
                )}
                {pris ? (
                    <Bouton libelle={t('Voir le panier')} onPress={voirPanier} />
                ) : (
                    <Bouton libelle={epuise ? t('Épuisée') : t('Ajouter au panier')} onPress={ajouter} desactive={epuise} />
                )}
            </View>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.surface },
    flex: { flex: 1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    erreur: { color: couleurs.erreurTexte },
    surEncre: { color: couleurs.surEncre },
    sansPhoto: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    compteur: {
        position: 'absolute', bottom: espace.e10, alignSelf: 'center', paddingHorizontal: espace.e3, paddingVertical: espace.e1,
        borderRadius: rayons.pilule, backgroundColor: 'rgba(11,12,12,0.55)',
    },
    feuille: {
        marginTop: -rayons.feuille, backgroundColor: couleurs.surface, borderTopLeftRadius: rayons.feuille, borderTopRightRadius: rayons.feuille,
        paddingHorizontal: espace.marge + 4, paddingTop: espace.e6, gap: espace.e2,
    },
    quantite: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
    nombre: { minWidth: 28, textAlign: 'center', fontVariant: ['tabular-nums'] },
    prix: { flexDirection: 'row', alignItems: 'baseline', gap: espace.e2, flexWrap: 'wrap', marginTop: espace.e1 },
    vignettes: { flexDirection: 'row', gap: espace.e2, marginTop: espace.e2 },
    vignette: { width: 56, height: 56, borderRadius: rayons.petit, overflow: 'hidden', backgroundColor: couleurs.surfaceVariante, borderWidth: 2, borderColor: 'transparent' },
    vignetteActive: { borderColor: couleurs.action },
    section: { gap: espace.e2, marginTop: espace.e4, marginBottom: espace.e2 },
    pastille: { position: 'absolute', top: 4, right: 2 },
    bandeau: {
        position: 'absolute', left: espace.marge, right: espace.marge, flexDirection: 'row', alignItems: 'center', gap: espace.e2,
        backgroundColor: couleurs.encre, borderRadius: rayons.tuile, paddingHorizontal: espace.e4, paddingVertical: espace.e3,
    },
    barre: {
        position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: espace.e3,
        paddingHorizontal: espace.marge, paddingTop: espace.e3, backgroundColor: couleurs.surface,
        borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: couleurs.filet,
    },
})
