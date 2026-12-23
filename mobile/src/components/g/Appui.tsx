/* Toucher commun à tout ce qui ressemble à un objet (bouton, rond, carte, tuile) : la chose
   s'enfonce sous le doigt et revient. Aucune couche de couleur posée par-dessus, donc aucun écart
   de teinte. Les lignes de liste gardent l'ondulation Android (une ligne qui rétrécit se lit mal).
   « Réduire les animations » : Reanimated pose la valeur finale. */
import React from 'react'
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'

const PressableAnime = Animated.createAnimatedComponent(Pressable)

export function Appui({ enfonce = 0.97, style, onPressIn, onPressOut, ...reste }: Omit<PressableProps, 'style'> & {
    /** Échelle sous le doigt : 0,97 bouton et carte, 0,86 icône seule. */
    enfonce?: number
    style?: StyleProp<ViewStyle>
}) {
    const e = useSharedValue(1)
    const anime = useAnimatedStyle(() => ({ transform: [{ scale: e.get() }] }))
    return (
        <PressableAnime
            {...reste}
            onPressIn={ev => { e.set(withTiming(enfonce, { duration: 110, easing: Easing.bezier(0.23, 1, 0.32, 1) })); onPressIn?.(ev) }}
            onPressOut={ev => { e.set(withSpring(1, { duration: 420, dampingRatio: 0.55 })); onPressOut?.(ev) }}
            style={[style, anime]}
        />
    )
}
