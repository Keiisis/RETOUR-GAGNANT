/* Signer un devis depuis l'application (carte-g n° 46) : support de la feuille unique
   Signer → Payer → Résultat (FeuilleSignature). Pour un devis du site (`documentId`),
   la feuille garde tout le parcours, montant visible dès la signature (lu dans la liste
   des documents, jamais inventé). Pour une proposition de séjour (`proposalId`, avec
   `selection` et `secretKey`), la signature est suivie de l'écran DevisPaiement.
   Toute la logique de signature vit dans lib/signature-devis. */

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { couleurs } from '../../config/theme'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { cleDocuments, lireDocumentsServeur, type Invoice } from '../../lib/documents-liste'
import { etatMemorise } from '../../lib/memoire'
import { referenceAffichee } from '../../lib/reference'
import { convertirEnXof } from '../../lib/tarif'
import { Entete } from '../../components/g/Entete'
import { FeuilleSignature } from '../../components/g/FeuilleSignature'

export default function SignatureDevisScreen({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'SignatureDevis'>) {
    const { t } = useLang()
    const { profile } = useAuth()
    const p = route.params
    const proposalId = 'proposalId' in p ? p.proposalId : undefined
    const documentId = 'documentId' in p ? p.documentId : undefined
    const secretKey = 'secretKey' in p ? p.secretKey : undefined
    const selection = 'selection' in p ? p.selection : undefined
    const [ouverte, setOuverte] = useState(true)
    /* Après la signature d'une proposition, l'écran suivant remplace celui-ci : les retours
       « fermée » qui en découlent ne doivent pas dépiler le nouvel écran. */
    const parti = useRef(false)

    /* Le devis : mémoire rapide d'abord, puis le serveur. undefined = en lecture ; null = introuvable. */
    const cleDocs = cleDocuments(profile?.id)
    const [doc, setDoc] = useState<Invoice | null | undefined>(() => (
        documentId ? etatMemorise<Invoice[]>(cleDocs, []).find(d => d.id === documentId) : null
    ))
    useEffect(() => {
        if (!documentId || doc) return
        let vivant = true
        lireDocumentsServeur()
            .then(l => { if (vivant) setDoc(l.find(d => d.id === documentId) ?? null) })
            .catch(() => { if (vivant) setDoc(null) })
        return () => { vivant = false }
    }, [documentId, doc])

    const fermer = useCallback(() => {
        if (parti.current) return
        setOuverte(false)
        navigation.goBack()
    }, [navigation])

    const surSignee = useCallback((suite: 'payer' | 'fin') => {
        if (suite === 'payer') return
        parti.current = true
        setOuverte(false)
        if (documentId) navigation.goBack()
        else navigation.replace('DevisPaiement', { secretKey, proposalId, selection })
    }, [documentId, navigation, proposalId, secretKey, selection])

    const total = doc === undefined || !documentId ? undefined
        : doc && typeof doc.amount === 'number' ? convertirEnXof(doc.amount, doc.currency) : null

    return (
        <View style={styles.ecran}>
            <Entete mode="poussee" titre={t('Signer le devis')} onRetour={() => navigation.goBack()} />
            <FeuilleSignature
                visible={ouverte && doc !== undefined}
                onFermer={fermer}
                onSignee={surSignee}
                objet={doc ? `${t('Devis')} ${doc.description || ''}`.trim() : t('Devis')}
                reference={doc ? referenceAffichee(doc.invoice_ref) : undefined}
                total={total}
                paiement={documentId ? { type: 'devis' } : undefined}
                documentId={documentId}
                proposalId={proposalId}
                selection={selection}
            />
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
})
