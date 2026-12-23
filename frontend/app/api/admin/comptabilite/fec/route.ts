import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { verifyApiAuth } from '@/lib/api-auth'
import { buildFec, serializeFec, fecBalance, type FecDoc, type FecPaiement, type FecRow } from '@/lib/fec-syscohada'
import { buildFecWorkbook } from '@/lib/fec-workbook'
import { bornesMois, enXof } from '@/lib/encaissements'
import { lireEncaissements, tauxServeur } from '@/lib/encaissements-serveur'

const DOC_COLS = 'id, numero, type, status, total, total_tva, sous_total, remise, currency, exchange_rate_applied, created_at, paid_at, payment_method, client_id, client_email, client_nom, client_prenom'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

const isValidPeriode = (p: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(p)
const isValidAnnee = (a: string) => /^\d{4}$/.test(a)

// ══════════════════════════════════════════════════════════════
// GET /api/admin/comptabilite/fec?periode=YYYY-MM  (ou ?annee=YYYY)
// Export FEC / SYSCOHADA (écritures en partie double) : fichier .txt tabulé,
// importable par un logiciel comptable / transmissible à l'expert-comptable.
// ══════════════════════════════════════════════════════════════
export async function GET(request: NextRequest) {
    const auth = await verifyApiAuth(request, 'admin')
    if (!auth.authenticated) return auth.error!
    if (!serviceKey) return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY manquante' }, { status: 500 })

    const { searchParams } = new URL(request.url)
    const periode = searchParams.get('periode')
    const annee = searchParams.get('annee')

    let start: Date, end: Date, label: string
    if (annee && isValidAnnee(annee)) {
        const y = Number(annee)
        start = new Date(Date.UTC(y, 0, 1)); end = new Date(Date.UTC(y + 1, 0, 1)); label = annee
    } else if (periode && isValidPeriode(periode)) {
        ({ start, end } = bornesMois(periode)); label = periode
    } else {
        label = new Date().toISOString().slice(0, 7);
        ({ start, end } = bornesMois(label))
    }
    const startIso = start.toISOString()
    const endIso = end.toISOString()
    const startDay = startIso.slice(0, 10)
    const endDay = endIso.slice(0, 10)

    const supabase = createClient(supabaseUrl, serviceKey)

    const [docsRes, depRes, encaissements, taux] = await Promise.all([
        // Ventes : factures ÉMISES dans la période (date = created_at)
        supabase.from('documents_financiers')
            .select(DOC_COLS)
            .eq('type', 'facture')
            .gte('created_at', startIso).lt('created_at', endIso),
        supabase.from('depenses')
            .select('id, titre, categorie, montant, devise, date_depense')
            .gte('date_depense', startDay).lt('date_depense', endDay),
        // Encaissements : même calcul que la clôture et le tableau de bord
        lireEncaissements(supabase, start, end).catch((e: Error) => e),
        tauxServeur(),
    ])

    // Une lecture ratée produisait un FEC vide mais « équilibré » : export
    // trompeur transmis à l'expert-comptable. On refuse.
    const erreurLecture = encaissements instanceof Error ? encaissements : docsRes.error || depRes.error
    if (erreurLecture || encaissements instanceof Error) {
        return NextResponse.json({ error: `Lecture comptable impossible : ${erreurLecture?.message}` }, { status: 500 })
    }
    const docs = (docsRes.data || []) as FecDoc[]
    const facturesEncaissees = encaissements.facturesEnLigne

    // Commande réglée sans facture : encaissement sans document, comme un
    // paiement externe (D trésorerie / C 411). La vente reste à facturer.
    const paiements: FecPaiement[] = [
        ...encaissements.paiements,
        ...encaissements.commandesSansFacture.map(c => ({
            id: c.id, montant: enXof(c.amount, c.currency, taux), date_paiement: c.created_at,
            type: c.payment_method, reference: `Commande ${c.id.slice(0, 8).toUpperCase()}`,
        })),
    ]

    // Factures liées aux paiements de la période mais émises un autre mois
    const idsLies = [...new Set(paiements.map(p => p.document_id).filter((x): x is string => !!x && !docs.some(d => d.id === x)))]
    const liesRes = idsLies.length
        ? await supabase.from('documents_financiers').select(DOC_COLS).in('id', idsLies)
        : { data: [] as FecDoc[], error: null }
    if (liesRes.error) {
        return NextResponse.json({ error: `Lecture comptable impossible : ${liesRes.error.message}` }, { status: 500 })
    }
    const docsRef = (liesRes.data || []) as FecDoc[]

    const toXof = (amount: number, currency?: string | null, fige?: number | null) => enXof(amount, currency, taux, fige)

    let rows: FecRow[]
    try {
        rows = buildFec({
            docs,
            paiements,
            depenses: depRes.data || [],
            facturesEncaissees,
            docsRef,
            toXof,
            validDate: new Date().toISOString().slice(0, 10).replace(/-/g, ''),
        })
    } catch (e) { // devise sans taux
        return NextResponse.json({ error: `Export impossible : ${(e as Error).message}` }, { status: 500 })
    }

    const balance = fecBalance(rows)

    // ── Format .txt réglementaire (import logiciels comptables) : ?format=txt ──
    const format = searchParams.get('format') || 'xlsx'
    if (format === 'txt') {
        const content = serializeFec(rows)
        // BOM UTF-8 pour compat tableurs/logiciels comptables
        const buffer = Buffer.from('﻿' + content, 'utf-8')
        return new NextResponse(buffer as unknown as BodyInit, {
            status: 200,
            headers: {
                'Content-Type': 'text/plain; charset=utf-8',
                'Content-Disposition': `attachment; filename="RGB_FEC_${label}.txt"`,
                'Content-Length': String(buffer.length),
                'X-FEC-Lines': String(rows.length),
                'X-FEC-Balanced': String(balance.balanced),
            },
        })
    }

    // ── Format Excel professionnel (défaut) : feuilles LISIBLES (Factures,
    //    Encaissements, Dépenses : une ligne par opération) + feuille partie
    //    double (expert-comptable) + synthèse ──────────────────────────────────
    const xlsxBuffer = await buildFecWorkbook(rows, balance, label, {
        docs,
        paiements,
        depenses: depRes.data || [],
        facturesEncaissees,
        docsRef,
        toXof,
    })
    return new NextResponse(xlsxBuffer as unknown as BodyInit, {
        status: 200,
        headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="RGB_FEC_${label}.xlsx"`,
            'Content-Length': String((xlsxBuffer as ArrayBuffer).byteLength),
            'X-FEC-Lines': String(rows.length),
            'X-FEC-Balanced': String(balance.balanced),
        },
    })
}
