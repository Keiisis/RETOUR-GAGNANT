/* Champ qui ouvre un choix dans une feuille du bas (pays, genre, type de document) :
   « Choisir » tant que rien n'est choisi, lignes radio, rien de coché d'office. */
import React, { useState } from 'react'
import { Text, StyleSheet } from 'react-native'
import { couleurs, espace, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { ChampChoix } from './Champ'
import { Feuille } from './Feuille'
import { Groupe, Ligne } from './Liste'

export type OptionsListe = Array<string | { code: string; label: string }>

export function ChampListe({ libelle, valeur, options, onChoisir, erreur }: {
    libelle: string; valeur: string; options: OptionsListe; onChoisir: (code: string) => void; erreur?: string
}) {
    const { t } = useLang()
    const [ouvert, setOuvert] = useState(false)
    const liste = options.map(o => typeof o === 'string' ? { code: o, label: o } : o)
    const choisi = liste.find(o => o.code === valeur)
    return (
        <>
            <ChampChoix libelle={libelle} valeur={choisi ? t(choisi.label) : null} ouvert={ouvert} onPress={() => setOuvert(true)} />
            {erreur ? <Text style={[texte.note, styles.erreur]}>{erreur}</Text> : null}
            <Feuille visible={ouvert} onFermer={() => setOuvert(false)} titre={libelle} crans={['large']}>
                <Groupe role="radiogroup" libelle={libelle}>
                    {liste.map(o => (
                        <Ligne key={o.code} type="radio" titre={t(o.label)} coche={o.code === valeur} onPress={() => { onChoisir(o.code); setOuvert(false) }} />
                    ))}
                </Groupe>
            </Feuille>
        </>
    )
}

const styles = StyleSheet.create({
    erreur: { color: couleurs.erreurTexte, paddingHorizontal: espace.e4, marginTop: espace.e1 },
})
