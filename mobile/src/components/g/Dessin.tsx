/* Dessins des couvertures graphiques de service (maquettes gs-*.html, data-motif).
   Trait gris sur bleu nuit, une seule couleur d'accent, ni dégradé ni halo.
   Généré depuis les SVG des maquettes ; le dessin du Fa (opèlè, Gbe Medji) reste
   en attente de validation par l'équipe RGB. Décoratif : masqué aux lecteurs d'écran. */

import React from 'react'
import { View } from 'react-native'
import Svg, { Circle, Ellipse, G, Path, Polygon, Polyline, Rect, Line, Text as SvgText } from 'react-native-svg'
import { couleurs as C, polices } from '../../config/theme'
import { RACINES_SOUS_TEXTE } from './ArbreVivant'

const SE2 = C.surEncre2

export type MotifService = 'arrivees' | 'statuts' | 'elevation' | 'opele' | 'parcelles' | 'paroles' | 'plan-f4' | 'route'

const MOTIFS: Record<MotifService, () => React.ReactElement> = {
  'arrivees': () => (
    <>
          <Rect x={86} y={90} width={214} height={94} rx={8}/><Rect x={100} y={100} width={16} height={16} rx={2}/><Path d="M100 108h16" strokeWidth={1}/><Rect x={120} y={100} width={16} height={16} rx={2}/><Path d="M120 108h16" strokeWidth={1}/><Rect x={140} y={100} width={16} height={16} rx={2}/><Path d="M140 108h16" strokeWidth={1}/><Rect x={160} y={100} width={16} height={16} rx={2}/><Path d="M160 108h16" strokeWidth={1}/><Rect x={180} y={100} width={16} height={16} rx={2}/><Path d="M180 108h16" strokeWidth={1}/><Rect x={200} y={100} width={16} height={16} rx={2}/><Path d="M200 108h16" strokeWidth={1}/><Rect x={220} y={100} width={16} height={16} rx={2}/><Path d="M220 108h16" strokeWidth={1}/><Rect x={240} y={100} width={16} height={16} rx={2}/><Path d="M240 108h16" strokeWidth={1}/><Rect x={260} y={100} width={16} height={16} rx={2}/><Path d="M260 108h16" strokeWidth={1}/><Rect x={100} y={120} width={16} height={16} rx={2} stroke={C.attente} strokeWidth={2.5}/><Path d="M100 128h16" strokeWidth={1}/><Rect x={120} y={120} width={16} height={16} rx={2} stroke={C.attente} strokeWidth={2.5}/><Path d="M120 128h16" strokeWidth={1}/><Rect x={140} y={120} width={16} height={16} rx={2} stroke={C.attente} strokeWidth={2.5}/><Path d="M140 128h16" strokeWidth={1}/><Rect x={160} y={120} width={16} height={16} rx={2} stroke={C.attente} strokeWidth={2.5}/><Path d="M160 128h16" strokeWidth={1}/><Rect x={180} y={120} width={16} height={16} rx={2} stroke={C.attente} strokeWidth={2.5}/><Path d="M180 128h16" strokeWidth={1}/><Rect x={200} y={120} width={16} height={16} rx={2} stroke={C.attente} strokeWidth={2.5}/><Path d="M200 128h16" strokeWidth={1}/><Rect x={220} y={120} width={16} height={16} rx={2} stroke={C.attente} strokeWidth={2.5}/><Path d="M220 128h16" strokeWidth={1}/><Rect x={100} y={140} width={16} height={16} rx={2}/><Path d="M100 148h16" strokeWidth={1}/><Rect x={120} y={140} width={16} height={16} rx={2}/><Path d="M120 148h16" strokeWidth={1}/><Rect x={140} y={140} width={16} height={16} rx={2}/><Path d="M140 148h16" strokeWidth={1}/><Rect x={160} y={140} width={16} height={16} rx={2}/><Path d="M160 148h16" strokeWidth={1}/><Rect x={180} y={140} width={16} height={16} rx={2}/><Path d="M180 148h16" strokeWidth={1}/><Rect x={200} y={140} width={16} height={16} rx={2}/><Path d="M200 148h16" strokeWidth={1}/><Rect x={220} y={140} width={16} height={16} rx={2}/><Path d="M220 148h16" strokeWidth={1}/><Rect x={240} y={140} width={16} height={16} rx={2}/><Path d="M240 148h16" strokeWidth={1}/><Rect x={100} y={160} width={16} height={16} rx={2}/><Path d="M100 168h16" strokeWidth={1}/><Rect x={120} y={160} width={16} height={16} rx={2}/><Path d="M120 168h16" strokeWidth={1}/><Rect x={140} y={160} width={16} height={16} rx={2}/><Path d="M140 168h16" strokeWidth={1}/><Rect x={160} y={160} width={16} height={16} rx={2}/><Path d="M160 168h16" strokeWidth={1}/><Rect x={180} y={160} width={16} height={16} rx={2}/><Path d="M180 168h16" strokeWidth={1}/><Rect x={200} y={160} width={16} height={16} rx={2}/><Path d="M200 168h16" strokeWidth={1}/>
    </>
  ),
  'statuts': () => (
    <>
          <Path d="M178 110h96v82h-96Z M190 126h72M190 138h72M190 150h56M190 162h64M190 174h40"/><Path d="M168 118v82h96"/>
          <G stroke={C.vertSurEncre} strokeWidth={2.2}><Circle cx={292} cy={168} r={27}/><Circle cx={292} cy={168} r={22}/></G><SvgText x={292} y={172} textAnchor="middle" fill={C.vertSurEncre} stroke="none" fontSize={13} fontFamily={polices.fort}>RCCM</SvgText>
    </>
  ),
  'elevation': () => (
    <>
          <Path d="M24 190H366"/><Path d="M86 190V150H246V190 M86 150V118H170"/><Path d="M170 118H246V150" strokeDasharray="3 6"/>
          <Path d="M150 190V166H170V190 M104 160h24v14h-24Z M196 160h24v14h-24Z M104 126h24v14h-24Z"/>
          <Path d="M258 112V190M294 112V190M330 112V190M246 130H330M246 150H330M246 170H330M258 130 294 150M294 150 330 170"/>
          <Path d="M60 118V190M54 118h12M54 190h12" stroke={C.attente} strokeWidth={2.5}/>
    </>
  ),
  'opele': () => (
    <>
          <Circle cx={196} cy={112} r={4}/><Path d="M193 115 128 194M199 115 264 194"/><Path d="M173 130.8a7 9 0 0 0 14 0Z" transform="rotate(39 180 130.8)" fill={C.emblemeFond}/><Path d="M205 130.8a7 9 0 0 0 14 0Z" transform="rotate(-39 212 130.8)" fill={C.emblemeFond}/><Path d="M158.7 148.18a7 9 0 0 0 14 0Z" transform="rotate(39 165.7 148.18)" fill={C.emblemeFond}/><Path d="M219.3 148.18a7 9 0 0 0 14 0Z" transform="rotate(-39 226.3 148.18)" fill={C.emblemeFond}/><Path d="M144.4 165.56a7 9 0 0 0 14 0Z" transform="rotate(39 151.4 165.56)" fill={C.emblemeFond}/><Path d="M233.6 165.56a7 9 0 0 0 14 0Z" transform="rotate(-39 240.6 165.56)" fill={C.emblemeFond}/><Path d="M130.1 182.94a7 9 0 0 0 14 0Z" transform="rotate(39 137.1 182.94)" fill={C.emblemeFond}/><Path d="M247.9 182.94a7 9 0 0 0 14 0Z" transform="rotate(-39 254.9 182.94)" fill={C.emblemeFond}/>
          <G stroke={C.attente} strokeWidth={2.5}><Path d="M300 114v14M330 114v14"/><Path d="M300 136v14M330 136v14"/><Path d="M300 158v14M330 158v14"/><Path d="M300 180v14M330 180v14"/></G>
    </>
  ),
  'parcelles': () => (
    <>
          <Path d="M30 122 112 114 118 186 36 192Z M112 114 200 120 196 184 118 186 M200 120 284 112 290 188 196 184 M284 112 362 122 356 184 290 188"/>
          <Path d="M200 120 284 112 290 188 196 184Z" stroke={C.attente} strokeWidth={2.5}/>
          <Path d="M140 130h40M138 146h44M136 162h46M300 132h40M302 150h38M304 168h36" strokeWidth={1}/><Rect x={27} y={119} width={6} height={6} fill={C.emblemeFond} stroke={SE2} strokeWidth={1.5}/><Rect x={109} y={111} width={6} height={6} fill={C.emblemeFond} stroke={SE2} strokeWidth={1.5}/><Rect x={115} y={183} width={6} height={6} fill={C.emblemeFond} stroke={SE2} strokeWidth={1.5}/><Rect x={33} y={189} width={6} height={6} fill={C.emblemeFond} stroke={SE2} strokeWidth={1.5}/><Rect x={197} y={117} width={6} height={6} fill={C.emblemeFond} stroke={SE2} strokeWidth={1.5}/><Rect x={193} y={181} width={6} height={6} fill={C.emblemeFond} stroke={SE2} strokeWidth={1.5}/><Rect x={281} y={109} width={6} height={6} fill={C.emblemeFond} stroke={SE2} strokeWidth={1.5}/><Rect x={287} y={185} width={6} height={6} fill={C.emblemeFond} stroke={SE2} strokeWidth={1.5}/><Rect x={359} y={119} width={6} height={6} fill={C.emblemeFond} stroke={SE2} strokeWidth={1.5}/><Rect x={353} y={181} width={6} height={6} fill={C.emblemeFond} stroke={SE2} strokeWidth={1.5}/>
    </>
  ),
  'paroles': () => (
    <>
          <Path d="M76 96H236a12 12 0 0 1 12 12V136a12 12 0 0 1 -12 12H110L88 166 94 148H76a12 12 0 0 1 -12 -12V108a12 12 0 0 1 12 -12Z"/>
          <Path d="M84 132H118M134 132H170M186 132H228" stroke={SE2} strokeWidth={4}/><Path d="M93 120 109 112M145 112 161 120M197 116H217" stroke={C.vertSurEncre} strokeWidth={2.2}/>
          <Path d="M222 128H330a12 12 0 0 1 12 12V164a12 12 0 0 1 -12 12H318L326 190 302 176H222a12 12 0 0 1 -12 -12V140a12 12 0 0 1 12 -12Z" fill={C.emblemeFond}/>
          <Path d="M230 162H266M282 162H326" stroke={SE2} strokeWidth={4}/><Path d="M240 148H256M296 152 312 144" stroke={C.vertSurEncre} strokeWidth={2.2}/>
    </>
  ),
  'plan-f4': () => (
    <>
          <Path d="M132 110H362V192H132Z" strokeWidth={3}/><Path d="M226 110V192M226 150H290M290 110V150M290 150H362M318 150V192"/>
          <Path d="M226 172a16 16 0 0 1 16 -16M290 132a14 14 0 0 1 -14 14M318 170a14 14 0 0 0 -14 14" strokeWidth={1}/><Path d="M136 114H222V188H136Z" stroke={C.attente} strokeWidth={2.5}/>
    </>
  ),
  'route': () => (
    <>
          <Path d="M10 182C96 182 128 122 206 122S300 170 380 150" strokeWidth={34} strokeLinecap="butt"/><Path d="M10 182C96 182 128 122 206 122S300 170 380 150" stroke={RACINES_SOUS_TEXTE} strokeWidth={31} strokeLinecap="butt"/><Path d="M10 182C96 182 128 122 206 122S300 170 380 150" stroke={C.attente} strokeWidth={2.5} strokeDasharray="12 10" strokeLinecap="butt"/>
    </>
  ),
}

export function Dessin({ motif }: { motif: MotifService }) {
    const M = MOTIFS[motif]
    return (
        <View style={{ position: 'absolute', top: -28, left: 0, right: 0, height: '100%' }} accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none">
            <Svg width="100%" height="100%" viewBox="0 0 390 320" preserveAspectRatio="xMidYMin slice" fill="none" stroke={C.surEncre3} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
                <M />
            </Svg>
        </View>
    )
}
