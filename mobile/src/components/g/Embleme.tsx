/* Logo officiel, recadré à ses vrais bords (assets/images/embleme.png, @2x, @3x : 112 dp de haut).
   Règle de Kevin (22/12) : posé tel quel, JAMAIS dans un rond ni une pastille. Sur le jaune son anneau
   disparaît et il ressemble à un rond sombre : là, on écrit seulement le nom. */
import React from 'react'
import { Image, type ImageStyle, type StyleProp } from 'react-native'

export function Embleme({ taille, style }: { /** Hauteur visible du logo, en dp. */ taille: number; style?: StyleProp<ImageStyle> }) {
    return (
        <Image
            source={require('../../../assets/images/embleme.png')}
            style={[{ height: taille, width: (taille * 985) / 927 }, style]}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            accessible={false}
        />
    )
}
