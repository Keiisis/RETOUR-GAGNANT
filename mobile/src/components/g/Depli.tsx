/* Liste dépliable groupée (gabarits-ecrans GE13 : Aide, Mentions légales) : une question ou un
   article par ligne, déplié sur place (chevron qui pivote, état « déplié » lu), une seule ligne
   ouverte à la fois. Mise en page système (LayoutAnimation), aucune boucle. */
import React, { useState } from 'react'
import { LayoutAnimation, Pressable, StyleSheet, Text, View } from 'react-native'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { Picto } from './Picto'

export interface ElementDepli { id: string; titre: string; texte: string }

export function ListeDepliable({ elements, ouvertInitial = null }: { elements: ElementDepli[]; ouvertInitial?: string | null }) {
    const [ouvert, setOuvert] = useState<string | null>(ouvertInitial)
    const basculer = (id: string) => {
        LayoutAnimation.configureNext(LayoutAnimation.create(200, 'easeInEaseOut', 'opacity'))
        setOuvert(o => (o === id ? null : id))
    }
    return (
        <View style={styles.groupe}>
            {elements.map((e, i) => {
                const deplie = ouvert === e.id
                return (
                    <View key={e.id} style={i > 0 && styles.filet}>
                        <Pressable
                            onPress={() => basculer(e.id)}
                            accessibilityRole="button"
                            accessibilityState={{ expanded: deplie }}
                            android_ripple={{ color: couleurs.presse }}
                            style={styles.tete}
                        >
                            <Text style={[texte.corpsFort, styles.encre, styles.flex]}>{e.titre}</Text>
                            <Picto name={deplie ? 'chevron-h' : 'chevron-b'} size={20} color={couleurs.texte2} />
                        </Pressable>
                        {deplie ? <Text style={[texte.corps, styles.gris, styles.corps]} selectable>{e.texte}</Text> : null}
                    </View>
                )
            })}
        </View>
    )
}

const styles = StyleSheet.create({
    groupe: { backgroundColor: couleurs.surface, borderRadius: rayons.groupe, overflow: 'hidden' },
    filet: { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: couleurs.filet },
    tete: { flexDirection: 'row', alignItems: 'center', gap: espace.e3, minHeight: 56, paddingHorizontal: espace.e4, paddingVertical: espace.e3 },
    corps: { paddingHorizontal: espace.e4, paddingBottom: espace.e4 },
    flex: { flex: 1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
})
