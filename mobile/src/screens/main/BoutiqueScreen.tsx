/* Boutique (carte-g n° 37, ge-boutique.html) : pile Recherche, grille native de 2 colonnes.
   Photo 4:5, nom, matière, prix lisible, bouton sur chaque carte (jamais au survol). Une pièce
   déjà prise passe à « Dans le panier » (stock 1 : on ne l'ajoute pas deux fois). La barre du
   panier, collée en bas, porte l'action de l'écran : « Voir le panier » (commande). Prix lus
   en base (GET /api/products), jamais dans le code. Tirer vers le bas recharge. */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Bouton, BoutonRond } from '../../components/g/Bouton'
import { Entete } from '../../components/g/Entete'
import { EtatErreur, EtatVide, Squelette } from '../../components/g/Etats'
import { Picto } from '../../components/g/Picto'
import { useCart } from '../../contexts/CartContext'
import { useLang } from '../../contexts/LangContext'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { matierePiece, nomPiece, prixUnitaire } from '../../lib/boutique'
import { fetchWithTimeout } from '../../lib/fetch'
import { aEnMemoire, avecMemoire, etatMemorise } from '../../lib/memoire'
import { formaterFcfa } from '../../lib/montant'
import type { BoutiqueProduct, RootStackParamList } from '../../navigation/AppNavigator'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'
const CLE = 'boutique-produits'

type Nav = NativeStackNavigationProp<RootStackParamList, 'Boutique'>

export default function BoutiqueScreen({ navigation }: { navigation: Nav }) {
    const { t } = useLang()
    const { cart, addToCart, cartCount, cartTotal } = useCart()
    const [produits, setProduits] = useState<BoutiqueProduct[]>(() => etatMemorise<BoutiqueProduct[]>(CLE, []))
    const [chargement, setChargement] = useState(() => !aEnMemoire(CLE))
    const [erreur, setErreur] = useState(false)
    const [rafraichit, setRafraichit] = useState(false)
    const [recherche, setRecherche] = useState('')

    const charger = useCallback(async () => {
        const r = await avecMemoire<BoutiqueProduct[]>(CLE, async () => {
            const res = await fetchWithTimeout(`${API_BASE}/api/products`, { timeoutMs: 10000 })
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const data = await res.json()
            return Array.isArray(data?.products) ? data.products as BoutiqueProduct[] : []
        }, liste => setProduits(liste), { fraicheurMs: 60_000 })
        setErreur(!r.ok)
        setChargement(false)
        setRafraichit(false)
    }, [])
    useEffect(() => { void charger() }, [charger])

    const visibles = useMemo(() => {
        const q = recherche.trim().toLocaleLowerCase('fr')
        return produits.filter(p => p.is_active !== false && (!q || nomPiece(p).toLocaleLowerCase('fr').includes(q)))
    }, [produits, recherche])

    const dansPanier = (id: string) => cart.some(c => c.product.id === id)
    const ajouter = (p: BoutiqueProduct) => {
        addToCart(p, 1)
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    }

    const carte = ({ item: p }: { item: BoutiqueProduct }) => {
        const pris = dansPanier(p.id)
        const epuise = p.stock <= 0
        const prix = formaterFcfa(prixUnitaire(p)) ?? t('Prix indisponible')
        const nom = nomPiece(p)
        return (
            <View style={styles.carte}>
                <Pressable
                    onPress={() => navigation.navigate('ProductDetail', { product: p })}
                    accessibilityRole="link"
                    accessibilityLabel={`${nom}, ${prix}${pris ? `, ${t('Dans le panier')}` : epuise ? `, ${t('Épuisée')}` : ''}`}
                    android_ripple={{ color: couleurs.presse }}
                    style={styles.lien}
                >
                    <View style={styles.photo}>
                        {p.images?.[0] ? <Image source={{ uri: p.images[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors /> : <Picto name="image" size={28} color={couleurs.texte2} />}
                    </View>
                    <View style={styles.textes}>
                        <Text style={[texte.corpsFort, styles.encre]} numberOfLines={2}>{nom}</Text>
                        <Text style={[texte.note, styles.gris]} numberOfLines={1}>{matierePiece(p)}</Text>
                        <Text style={[texte.corpsFort, styles.encre]}>{prix}</Text>
                    </View>
                </Pressable>
                {pris ? (
                    <View style={styles.pris} accessible accessibilityLabel={t('Dans le panier')}>
                        <Picto name="coche" size={16} color={couleurs.actionTexte} strokeWidth={2.2} />
                        <Text style={[texte.bouton, { color: couleurs.actionTexte }]}>{t('Dans le panier')}</Text>
                    </View>
                ) : (
                    <Bouton
                        libelle={epuise ? t('Épuisée') : t('Ajouter au panier')}
                        variante="tonal"
                        desactive={epuise}
                        onPress={() => ajouter(p)}
                        accessibilityLabel={`${t('Ajouter au panier')} : ${nom}`}
                    />
                )}
            </View>
        )
    }

    return (
        <View style={styles.ecran}>
            <Entete
                mode="poussee"
                titre={t('Boutique')}
                onRetour={navigation.goBack}
                actions={<BoutonRond picto="recu" libelle={t('Mes commandes')} onPress={() => navigation.navigate('Orders')} />}
            />
            {chargement ? (
                <View style={styles.grilleSquelette} accessible accessibilityLabel={t('Chargement')} accessibilityState={{ busy: true }}>
                    {[0, 1, 2, 3].map(i => (
                        <View key={i} style={styles.carte}>
                            <View style={[styles.photo, { backgroundColor: couleurs.squelette }]} />
                            <View style={styles.textes}><Squelette largeur="80%" /><Squelette largeur="50%" hauteur={12} /><Squelette largeur="60%" /></View>
                        </View>
                    ))}
                </View>
            ) : erreur && produits.length === 0 ? (
                <EtatErreur phrase={t('La boutique ne se charge pas pour le moment.')} onReessayer={() => { setChargement(true); void charger() }} />
            ) : (
                <FlatList
                    data={visibles}
                    keyExtractor={p => p.id}
                    numColumns={2}
                    renderItem={carte}
                    columnWrapperStyle={styles.colonnes}
                    contentContainerStyle={[styles.liste, { paddingBottom: cartCount > 0 ? 120 : espace.e8 }]}
                    keyboardShouldPersistTaps="handled"
                    refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); void charger() }} tintColor={couleurs.action} colors={[couleurs.action]} />}
                    ListHeaderComponent={
                        <View style={styles.tete}>
                            <Text style={[texte.sous, styles.gris]}>{t('Pièces uniques, chacune en un seul exemplaire.')}</Text>
                            <View style={styles.recherche}>
                                <Picto name="loupe" size={20} color={couleurs.texte2} />
                                <TextInput
                                    value={recherche}
                                    onChangeText={setRecherche}
                                    placeholder={t('Rechercher un produit')}
                                    placeholderTextColor={couleurs.texte2}
                                    accessibilityLabel={t('Rechercher un produit')}
                                    returnKeyType="search"
                                    style={[texte.corps, styles.saisie]}
                                />
                                {recherche ? <BoutonRond picto="croix" libelle={t('Effacer la recherche')} onPress={() => setRecherche('')} /> : null}
                            </View>
                        </View>
                    }
                    ListEmptyComponent={
                        recherche
                            ? <EtatVide picto="loupe" titre={t('Aucune pièce trouvée')} phrase={t('Essayez un autre nom.')} />
                            : <EtatVide picto="sac" titre={t('Aucune pièce en vente pour le moment')} phrase={t('Les nouvelles pièces apparaîtront ici dès leur mise en vente.')} />
                    }
                />
            )}

            {cartCount > 0 ? (
                <View style={styles.barre}>
                    <View style={styles.flex} accessible accessibilityLabel={`${formaterFcfa(cartTotal)}, ${cartCount} ${cartCount > 1 ? t('pièces dans le panier') : t('pièce dans le panier')}`}>
                        <Text style={[texte.corpsFort, styles.surEncre]}>{formaterFcfa(cartTotal)}</Text>
                        <Text style={[texte.note, styles.surEncre2]}>{cartCount} {cartCount > 1 ? t('pièces dans le panier') : t('pièce dans le panier')}</Text>
                    </View>
                    <Bouton libelle={t('Voir le panier')} onPress={() => navigation.navigate('Checkout', { cart, total: cartTotal })} />
                </View>
            ) : null}
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    flex: { flex: 1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    surEncre: { color: couleurs.surEncre },
    surEncre2: { color: couleurs.surEncre2 },
    tete: { gap: espace.e3, paddingBottom: espace.e4, paddingHorizontal: espace.e1 },
    recherche: {
        flexDirection: 'row', alignItems: 'center', gap: espace.e2, minHeight: 56,
        backgroundColor: couleurs.surface, borderRadius: rayons.pilule, paddingLeft: espace.e4, paddingRight: espace.e1,
    },
    saisie: { flex: 1, color: couleurs.texte, paddingVertical: espace.e2 },
    liste: { paddingHorizontal: espace.marge - 4 },
    colonnes: { gap: espace.e3 },
    grilleSquelette: { flexDirection: 'row', flexWrap: 'wrap', gap: espace.e3, paddingHorizontal: espace.marge, paddingTop: espace.e2 },
    carte: { flex: 1, maxWidth: '50%', minWidth: 150, marginBottom: espace.e4, gap: espace.e2 },
    lien: { borderRadius: rayons.tuile, overflow: 'hidden' },
    photo: {
        aspectRatio: 4 / 5, borderRadius: rayons.tuile, overflow: 'hidden', backgroundColor: couleurs.surfaceVariante,
        alignItems: 'center', justifyContent: 'center',
    },
    textes: { gap: 2, paddingTop: espace.e2, paddingHorizontal: espace.e1 },
    pris: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espace.e1 },
    barre: {
        position: 'absolute', left: espace.marge, right: espace.marge, bottom: espace.e4,
        flexDirection: 'row', alignItems: 'center', gap: espace.e3,
        backgroundColor: couleurs.encre, borderRadius: rayons.carte, paddingLeft: espace.e5, paddingRight: espace.e2, paddingVertical: espace.e2,
    },
})
