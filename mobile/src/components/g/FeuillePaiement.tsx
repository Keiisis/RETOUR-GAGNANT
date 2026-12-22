/* Feuille de paiement UNIQUE (notes-g § 1 et § 12, g-android-paiement.html).
   · Bloc montant toujours visible, en tête : objet, référence (mono), détail,
     « Total à régler », montant, conversion.
   · Moyens en lignes radio, RIEN de coché à l'ouverture.
   · « Payer <montant> » inactif + raison tant que rien n'est choisi.
   · Le montant vient de la base / l'API (prop `total`) ; `null` → « Prix indisponible »
     et paiement impossible. Aucun prix écrit dans ce composant.
   · Le résultat (succès / attente / échec) s'affiche dans la même feuille, au cran moyen. */

import React, { createContext, useContext, useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { formaterFcfa, formaterNombre } from '../../lib/montant'
import { referenceAffichee } from '../../lib/reference'
import { Bouton } from './Bouton'
import { ContexteFeuille, Feuille, PiedFeuille, useFeuille } from './Feuille'
import { Groupe, Ligne } from './Liste'
import { ResultatContenu, type ResultatProps } from './Resultat'

export interface MoyenPaiement { cle: string; titre: string; sous: string }

export const MOYENS_KKIAPAY: MoyenPaiement[] = [
    { cle: 'mobile_money', titre: 'Mobile Money', sous: 'MTN MoMo, Moov Money, sans quitter l’app' },
    { cle: 'carte', titre: 'Carte bancaire', sous: 'Visa, Mastercard, page sécurisée 3-D Secure' },
]

export interface LigneMontant { libelle: string; montant: number }

/** Reçoit la clé du moyen choisi (résumé du résultat : ligne « Moyen »). */
export const SuiviMoyen = createContext<((cle: string) => void) | null>(null)

export interface FeuillePaiementProps {
    visible: boolean
    onFermer: () => void
    /** « Recherche ancestrale », « Billet Privilège × 2 »… */
    objet: string
    /** DEV-2026-0012, RG-CMD-… (mono). */
    reference?: string
    /** Détail (billets × quantité, produits, livraison, remise), montants lus en base. */
    lignes?: LigneMontant[]
    /** Total en XOF lu en base / API. null = indisponible. */
    total: number | null
    /** « soit 250,00 €, débité en francs CFA (XOF) », calculé par l'appelant. */
    conversion?: string
    /** « Étape 2 sur 2 » quand la feuille suit la signature. */
    etape?: string
    moyens?: MoyenPaiement[]
    onPayer: (moyen: string) => void
    paiementEnCours?: boolean
    /** Paiement fermé (réglage admin, clé absente) : phrase écrite sous le bouton inactif. */
    indisponible?: string
    /** Présent : la feuille montre le résultat à la place du formulaire. */
    resultat?: Omit<ResultatProps, 'onFermer'> & { onFermer?: () => void }
}

export function FeuillePaiement({
    visible, onFermer, objet, reference, lignes, total, conversion, etape,
    moyens = MOYENS_KKIAPAY, onPayer, paiementEnCours, indisponible, resultat,
}: FeuillePaiementProps) {
    const { t } = useLang()
    const parent = useContext(ContexteFeuille)
    /* Dans une feuille déjà ouverte (flux Signer → Payer) : pas de seconde feuille,
       le contenu prend la place de l'étape précédente. */
    const integre = !!parent.poserPied
    const suivreMoyen = useContext(SuiviMoyen)
    const [moyen, setMoyen] = useState<string | null>(null)
    useEffect(() => { if (visible) setMoyen(null) }, [visible])
    useEffect(() => { if (moyen) suivreMoyen?.(moyen) }, [moyen, suivreMoyen])
    const { bloquer } = parent
    useEffect(() => {
        if (!integre) return
        bloquer?.(!!paiementEnCours)
        return () => bloquer?.(false)
    }, [integre, bloquer, paiementEnCours])

    const chiffre = formaterFcfa(total)
    const raison = !chiffre
        ? t('Prix indisponible pour le moment. Réessayez plus tard.')
        : indisponible ? indisponible
        : !moyen ? t('Choisissez un moyen de paiement pour continuer.') : undefined

    const boutonPayer = (
        <Bouton
            libelle={chiffre ? `${t('Payer')} ${chiffre}` : t('Payer')}
            onPress={() => moyen && onPayer(moyen)}
            desactive={!!raison}
            raison={raison}
            note={t('En confirmant, vous acceptez les conditions de vente de Retour Gagnant Bénin.')}
            chargement={paiementEnCours}
            plein
        />
    )

    if (resultat) {
        return integre
            ? <ResultatDansFeuille resultat={resultat} />
            : (
                <Feuille visible={visible} onFermer={onFermer} crans={['moyen']}>
                    <ResultatDansFeuille resultat={resultat} />
                </Feuille>
            )
    }

    const contenu = (
        <>
            {integre ? <PiedFeuille>{boutonPayer}</PiedFeuille> : null}
            <BlocMontant objet={objet} reference={reference} lignes={lignes} total={total} conversion={conversion} />

            <Text style={[texte.sous, styles.gris, styles.intitule]}>{t('Moyen de paiement')}</Text>
            <Groupe role="radiogroup" libelle={t('Moyen de paiement')} style={styles.groupeMoyens}>
                {moyens.map(m => (
                    <Ligne
                        key={m.cle}
                        type="radio"
                        titre={t(m.titre)}
                        sous={t(m.sous)}
                        coche={moyen === m.cle}
                        onPress={() => setMoyen(m.cle)}
                        desactive={!chiffre}
                    />
                ))}
            </Groupe>
        </>
    )

    if (integre) return contenu
    return (
        <Feuille
            visible={visible}
            onFermer={onFermer}
            titre={t('Payer')}
            sousTitre={etape}
            crans={['large']}
            fermable={!paiementEnCours}
            pied={boutonPayer}
        >
            {contenu}
        </Feuille>
    )
}

/** Bloc montant, toujours visible en tête de la feuille (Signer comme Payer). */
export function BlocMontant({ objet, reference, lignes, total, conversion }: {
    objet: string; reference?: string; lignes?: LigneMontant[]; total: number | null; conversion?: string
}) {
    const { t } = useLang()
    const chiffre = formaterFcfa(total)
    return (
        <View
            style={styles.montant}
            accessible
            accessibilityLabel={`${objet}. ${t('Total à régler')} : ${chiffre ?? t('prix indisponible')}`}
        >
            <View style={styles.montantTete}>
                <Text style={[texte.corpsFort, styles.encre, styles.flex]}>{objet}</Text>
                {reference ? <Text style={[texte.mono, styles.gris]}>{referenceAffichee(reference)}</Text> : null}
            </View>
            {lignes?.length ? (
                <View style={styles.lignes}>
                    {lignes.map(l => (
                        <View key={l.libelle} style={styles.ligneMontant}>
                            <Text style={[texte.sous, styles.gris, styles.flex]}>{l.libelle}</Text>
                            <Text style={[texte.sous, styles.encre]}>{formaterFcfa(l.montant)}</Text>
                        </View>
                    ))}
                </View>
            ) : null}
            <Text style={[texte.sous, styles.gris]}>{t('Total à régler')}</Text>
            {chiffre ? (
                <Text style={[texte.montant, styles.encre]}>
                    {formaterNombre(total)}
                    <Text style={[texte.corpsFort, styles.encre]}>{' FCFA'}</Text>
                </Text>
            ) : (
                <Text style={[texte.titreFort, styles.encre]}>{t('Prix indisponible')}</Text>
            )}
            {chiffre && conversion ? <Text style={[texte.note, styles.gris]}>{conversion}</Text> : null}
        </View>
    )
}

function ResultatDansFeuille({ resultat }: { resultat: NonNullable<FeuillePaiementProps['resultat']> }) {
    const { fermer } = useFeuille()
    return <ResultatContenu {...resultat} onFermer={resultat.onFermer ?? fermer} />
}

const styles = StyleSheet.create({
    montant: { backgroundColor: couleurs.surfaceVariante, borderRadius: rayons.tuile, padding: espace.e4, gap: espace.e1, marginTop: espace.e2 },
    montantTete: { flexDirection: 'row', alignItems: 'baseline', gap: espace.e3, marginBottom: espace.e1 },
    lignes: { gap: espace.e1, marginBottom: espace.e2 },
    ligneMontant: { flexDirection: 'row', gap: espace.e3 },
    flex: { flex: 1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    intitule: { marginTop: espace.e5, marginBottom: espace.e2 },
    groupeMoyens: { borderWidth: 1, borderColor: couleurs.filet },
})
