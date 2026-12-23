/* Recherche d'un service (route `Services`, ouverte par la loupe) : grand titre, champ de recherche,
   puis le catalogue filtré (components/g/Catalogue.tsx, partagé avec Démarches). */

import React, { useMemo, useState } from 'react'
import { RefreshControl, StyleSheet, Text, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { couleurs, espace, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { ActionsRacine } from '../../components/g/ActionsRacine'
import { BarreRecherche, sansAccent } from '../../components/g/BarreRecherche'
import { Familles, useCatalogue } from '../../components/g/Catalogue'
import { EcranRacine } from '../../components/g/EcranRacine'
import { EtatErreur, EtatVide, SqueletteListe } from '../../components/g/Etats'

export default function ServicesScreen() {
    const { t } = useLang()
    const navigation = useNavigation()
    const { services, chargement, erreur, relire } = useCatalogue()
    const [rafraichit, setRafraichit] = useState(false)
    const [recherche, setRecherche] = useState('')

    const trouves = useMemo(() => {
        const q = sansAccent(recherche)
        return services.filter(s => !q || sansAccent(`${t(s.title)} ${t(s.subtitle)}`).includes(q))
    }, [services, recherche, t])

    return (
        <EcranRacine
            titre={t('Services')}
            onRetour={navigation.goBack}
            actions={<ActionsRacine recherche={false} />}
            keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); void relire().finally(() => setRafraichit(false)) }} tintColor={couleurs.action} colors={[couleurs.action]} />}
        >
            <BarreRecherche libelle={t('Rechercher une prestation')} valeur={recherche} onChange={setRecherche} />

            {chargement && !services.length ? (
                <View style={styles.marges}><SqueletteListe n={4} /></View>
            ) : erreur && !services.length ? (
                <EtatErreur onReessayer={() => void relire()} />
            ) : !trouves.length ? (
                <EtatVide
                    picto="loupe"
                    titre={t('Aucune prestation trouvée')}
                    phrase={t('Essayez un autre mot-clé.')}
                />
            ) : (
                <Familles services={trouves} />
            )}
            {erreur && services.length ? (
                <Text style={[texte.note, styles.horsLigne]}>{t('Actualisation impossible pour le moment. Tirez pour réessayer.')}</Text>
            ) : null}
        </EcranRacine>
    )
}

const styles = StyleSheet.create({
    marges: { marginHorizontal: espace.marge },
    horsLigne: { color: couleurs.texte2, marginHorizontal: espace.marge + 4, marginTop: espace.e3 },
})
