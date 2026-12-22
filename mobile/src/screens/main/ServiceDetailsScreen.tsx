/* Fiche de repli générique d'un service (g-services\gs-service-details.html).
   Aucun service du catalogue n'y mène aujourd'hui (les 13 ont un écran dédié) :
   elle sert au service ajouté dans l'admin sans écran. Ce que l'admin saisit
   (titre, sous-titre, prestations, documents, tarif) est lu à l'API
   (/api/services/<slug>) et montré en squelette pendant la lecture.
   Le tarif est celui de la base ; sans lecture, « Prix indisponible ». */

import React, { useState } from 'react'
import { View } from 'react-native'
import { FeuilleRdvService } from '../../components/g/FeuilleRdvService'
import { Faits, FicheService, ListeSimple, Paragraphe } from '../../components/g/FicheService'
import { Squelette } from '../../components/g/Etats'
import { useLang } from '../../contexts/LangContext'
import { getServiceMode } from '../../lib/service-mode'
import { prixAffiche, useServiceBase } from '../../lib/prix-services'
import { espace } from '../../config/theme'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function ServiceDetailsScreen({ route, navigation }: { route: any; navigation: any }) {
    const { t } = useLang()
    const { serviceId, title } = (route.params ?? {}) as { serviceId?: string; title?: string }
    const { service, etat } = useServiceBase(String(serviceId ?? ''))
    const [rdv, setRdv] = useState(false)
    const mode = getServiceMode({ slug: serviceId })
    const nom = service?.title || title || ''
    const prix = prixAffiche(service)

    const lecture = etat === 'lecture' && !service
    const valeurTarif = prix ?? (etat === 'indisponible' ? t('Prix indisponible') : t('Établi en rendez-vous'))

    const agir = () => {
        if (mode === 'form') navigation.navigate('NationaliteForm')
        else if (mode === 'shop') navigation.navigate('Boutique')
        else if (mode === 'booking') navigation.navigate('Fa')
        else setRdv(true)
    }

    return (
        <>
            <FicheService
                titre={nom ? t(nom) : ' '}
                sousTitre={service?.subtitle ? t(service.subtitle) : undefined}
                navigation={navigation}
                partage={`${nom} : https://www.retourgagnantbenin.bj/services/${serviceId ?? ''}`}
                action={{
                    libelle: mode === 'form' ? t('Déposer ma demande') : mode === 'shop' ? t('Ouvrir la boutique') : mode === 'booking' ? t('Réserver ma consultation') : t('Prendre rendez-vous'),
                    onPress: agir,
                }}
            >
                {lecture ? (
                    <View style={{ gap: espace.e3, padding: espace.marge }} accessibilityState={{ busy: true }}>
                        <Squelette hauteur={20} largeur="70%" />
                        <Squelette hauteur={14} />
                        <Squelette hauteur={14} largeur="85%" />
                    </View>
                ) : (
                    <>
                        <Faits lignes={[{ titre: t('Tarif'), valeur: valeurTarif }]} />
                        {service?.description ? <Paragraphe>{t(service.description)}</Paragraphe> : null}
                        {service?.features.length ? <ListeSimple titre={t('Ce que nous proposons')} items={service.features.map(f => t(f))} /> : null}
                        {service?.documents.length ? <ListeSimple titre={t('Documents requis')} items={service.documents.map(d => t(d))} /> : null}
                    </>
                )}
            </FicheService>
            <FeuilleRdvService visible={rdv} onFermer={() => setRdv(false)} service={nom} />
        </>
    )
}
