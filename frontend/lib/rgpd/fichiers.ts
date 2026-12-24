// ══════════════════════════════════════════════════════════════
//  RGPD : effacement des fichiers envoyés par une personne
//  (passeports, actes, pièces de dossier, photos, vocaux) et de son arbre.
//
//  À appeler AVANT l'effacement des lignes : ce sont elles qui mènent aux
//  fichiers. Une erreur arrête tout, les lignes restent et l'on recommence.
//
//  Une fiche ne prouve rien à elle seule : le client écrit lui-même certaines
//  lignes et pourrait y inscrire le fichier d'un autre. Un fichier n'est donc
//  supprimé que s'il est rangé au nom de la personne, ou si aucun autre
//  dossier ne le cite. Dans le doute il reste, et le rapport le compte.
//
//  Jamais touchés : `justificatifs-compta` (comptabilité), `sauvegardes`,
//  documents produits par l'agence (`client_documents.origine = 'agence'`).
// ══════════════════════════════════════════════════════════════
import type { SupabaseClient } from '@supabase/supabase-js'
import { motifEmailExact } from '@/lib/email-motif'
import { lireLigneDocument } from '@/lib/nationality-docs'
import { cleCorbeille } from '@/lib/nationality-corbeille'
import { BUCKET_VOCAUX } from '@/lib/messages-vocaux'
import { toutesLesLignes } from '@/lib/lire-tout'

type Ligne = Record<string, unknown>
type Reponse = PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>

const PAGE = 1000
const NAT = 'nationality_documents'

/** Table (ou, si `souple`, colonne) absente = rien à effacer. Toute autre erreur arrête l'effacement. */
async function lire(requete: Reponse, souple = false): Promise<Ligne[]> {
    const { data, error } = await requete
    if (error && !(souple ? /^(42P01|42703|PGRST20[45])$/ : /^(42P01|PGRST205)$/).test(error.code || '')) {
        throw new Error(`Accès aux fiches impossible : ${error.message}`)
    }
    return (data as Ligne[] | null) ?? []
}

/** Chemin d'un fichier dans `bucket`, depuis un chemin brut ou une URL ; '' si vide, null si inexploitable. */
function cheminDans(bucket: string, valeur: unknown): string | null {
    let v = String(valeur ?? '')
    if (!v) return ''
    const m = v.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/([^?#]+)/)
    if (m) {
        if (m[1] !== bucket) return null
        try { v = decodeURIComponent(m[2]) } catch { return null }
    } else if (/^https?:/i.test(v)) return null
    // 1 024 : longueur maximale d'un chemin de stockage. Au-delà, valeur forgée.
    return v.length > 1024 ? null : v.replace(/^\/+/, '')
}

export async function effacerFichiers(
    sb: SupabaseClient,
    email: string,
    /** Compte du client, s'il en a un. Ne jamais appeler pour un compte de l'équipe. */
    id: string | null,
): Promise<{ supprimes: number; gardes: string[]; arbres: number; echecArbre: string }> {
    const cible = email.toLowerCase().trim()
    const motif = motifEmailExact(cible)
    if (!motif) throw new Error('Adresse e-mail inexploitable')

    const tout = (table: string, colonnes: string) => lire(
        toutesLesLignes(sb, table, colonnes).then(data => ({ data, error: null }), error => ({ data: null, error })))
    const contenu = async (bucket: string, dossier: string, search?: string) => {
        const lus: { name: string; id: string | null }[] = []
        for (;;) {
            const { data, error } = await sb.storage.from(bucket).list(dossier, { limit: PAGE, offset: lus.length, search })
            if (error && !/not found/i.test(error.message)) throw new Error(`Lecture du stockage impossible : ${error.message}`)
            lus.push(...(data ?? []))
            if ((data?.length ?? 0) < PAGE) return lus
        }
    }
    const lister = async (bucket: string, dossier: string): Promise<string[]> =>
        (await Promise.all((await contenu(bucket, dossier)).map(f =>
            f.id ? [`${dossier}/${f.name}`] : lister(bucket, `${dossier}/${f.name}`)))).flat()

    const aSupprimer = new Map<string, Set<string>>()
    const gardes: string[] = []
    const trier = (bucket: string, valeurs: unknown[], aElle: (c: string) => boolean) => {
        for (const v of new Set(valeurs)) {
            const c = cheminDans(bucket, v)
            if (c === '') continue
            if (c === null || !aElle(c)) { gardes.push(`${bucket} : ${String(v).slice(0, 300)}`); continue }
            aSupprimer.set(bucket, (aSupprimer.get(bucket) ?? new Set()).add(c))
        }
    }

    // ── Pièces déposées ──
    const fiches = [
        ...await lire(sb.from('client_documents').select('*').ilike('client_email', motif)),
        ...(id ? await lire(sb.from('client_documents').select('*').eq('client_id', id)) : []),
    ].filter(f => f.origine !== 'agence')
    const mesFiches = new Set(fiches.map(f => String(f.id)))
    const prises = new Set((await tout('client_documents', 'id, storage_path, file_url'))
        .filter(f => !mesFiches.has(String(f.id)))
        .map(f => cheminDans('client-documents', f.storage_path || f.file_url)))
    trier('client-documents', [
        ...fiches.map(f => f.storage_path || f.file_url),
        ...await lister('client-documents', cible.replace(/[^\w.@-]/g, '_')),
        ...(id ? await lister('client-documents', id) : []),
    ], c => !prises.has(c))

    // ── Pièces de nationalité : demandes, brouillons, corbeille ──
    const demandes = await tout('nationality_applications', 'id, email, documents_uploaded')
    const brouillons: { fichier: string; email: string; lignes: unknown[] }[] = []
    const noms = (await contenu(NAT, 'brouillons')).filter(f => f.id).map(f => `brouillons/${f.name}`)
    for (let i = 0; i < noms.length; i += 10) {
        await Promise.all(noms.slice(i, i + 10).map(async fichier => {
            const { data, error } = await sb.storage.from(NAT).download(fichier)
            if (error) {
                // Purgé entre-temps : storage-js ne le dit que par le code de la réponse d'origine.
                const e = error as { status?: number; originalError?: { status?: number } }
                if ([400, 404].includes(e.status ?? e.originalError?.status ?? 0)) return
                throw new Error(`Lecture d'un brouillon impossible : ${error.message}`)
            }
            try {
                const b = JSON.parse(await data.text())
                brouillons.push({ fichier, email: String(b.form?.email ?? ''), lignes: Array.isArray(b.documents) ? b.documents : [] })
            } catch { /* brouillon illisible : la purge des 30 jours s'en charge */ }
        }))
    }
    const lignesDe = (d: Ligne) => Array.isArray(d.documents_uploaded) ? d.documents_uploaded as unknown[] : []
    const cheminLigne = (l: unknown) => { const lu = lireLigneDocument(l); return lu?.ok ? lu.path : '' }
    const aElle = (adresse: unknown) => String(adresse ?? '').toLowerCase().trim() === cible
    const miennes = demandes.filter(d => aElle(d.email))
    const mesBrouillons = brouillons.filter(b => aElle(b.email))
    const autrui = new Set([
        ...demandes.filter(d => !aElle(d.email)).flatMap(lignesDe),
        ...brouillons.filter(b => !aElle(b.email)).flatMap(b => b.lignes),
    ].map(cheminLigne).filter(Boolean))
    const racine = (c: string) => c.split('/')[0]
    const dossiersAutrui = new Set([...autrui].map(racine))
    const nat = [...miennes.flatMap(lignesDe), ...mesBrouillons.flatMap(b => b.lignes)].map(cheminLigne)
    const mesDossiers = new Set(nat.filter(Boolean).map(racine))
    const auCompte = (d: string) => !!id && d.startsWith(`nat-${id}-`)
    if (id) {
        for (const d of await contenu(NAT, '', `nat-${id}-`)) {
            // Déposées depuis son compte mais citées par un proche : elles sont à ce proche.
            if (auCompte(d.name)) nat.push(...(await lister(NAT, d.name)).filter(c => !autrui.has(c)))
        }
    }
    // Corbeille : la demande, si elle existe encore, dit à qui sont les pièces
    // (son e-mail a pu être corrigé depuis) ; sinon, l'e-mail de l'époque.
    const cle = cleCorbeille(cible)
    const parId = new Map(demandes.map(d => [String(d.id), d]))
    const maCorbeille = (d: string) => {
        const demande = parId.get(d.slice(cle.length + 1))
        return demande ? aElle(demande.email) : d.startsWith(cle)
    }
    const origine = (c: string) => c.replace(/^corbeille\/[^/]+\/(client-[^/]+\/)?/, '')
    await Promise.all((await contenu(NAT, 'corbeille')).map(async jour => {
        for (const d of await contenu(NAT, `corbeille/${jour.name}`)) {
            const ancienRangement = (mesDossiers.has(d.name) || auCompte(d.name)) && !dossiersAutrui.has(d.name)
            if (maCorbeille(d.name) || ancienRangement) nat.push(...await lister(NAT, `corbeille/${jour.name}/${d.name}`))
        }
    }))
    trier(NAT, [...nat, ...mesBrouillons.map(b => b.fichier)], c => !autrui.has(origine(c)))

    // ── Pièces de l'app et photos de profil ──
    const fichesTraitees: [string, string[]][] = []
    if (id) {
        for (const bucket of ['dossier-documents', 'avatars']) trier(bucket, await lister(bucket, id), () => true)
        for (const table of ['dossier_documents', 'documents']) {
            const pieces = await lire(sb.from(table).select('*').eq('client_id', id), true)
            // Fichier rangé ailleurs : la fiche reste, c'est elle qui permet de le retrouver.
            const traitees = pieces.filter(p => !p.file_url || cheminDans('dossier-documents', p.file_url)?.startsWith(`${id}/`))
            gardes.push(...pieces.filter(p => !traitees.includes(p)).map(p => `${table} : ${String(p.file_url).slice(0, 300)}`))
            fichesTraitees.push([table, traitees.map(p => String(p.id))])
        }
    }

    // ── Arbre généalogique : du compte, ou créé par l'équipe avec son seul e-mail ──
    const arbres = [
        ...(id ? await lire(sb.from('trees').select('id').eq('user_id', id)) : []),
        ...await lire(sb.from('trees').select('id').ilike('client_email', motif).is('user_id', null)),
    ].map(a => String(a.id))
    if (arbres.length) {
        // Rangement : « <qui a déposé>/<arbre>/<fichier> ».
        const dansSesArbres = (c: string) => arbres.includes(c.split('/')[1])
        const actes = await lire(sb.from('genealogy_documents').select('file_path').in('tree_id', arbres))
        const photos = await lire(sb.from('persons').select('avatar_url').in('tree_id', arbres).not('avatar_url', 'is', null))
        trier('genealogia-docs', actes.map(a => a.file_path), dansSesArbres)
        trier('genealogia-avatars', photos.map(p => p.avatar_url), dansSesArbres)
    }

    // ── Messages vocaux, les siens et nos réponses : « <conversation>/<fichier> » ──
    const conversations = [...new Set([
        ...await lire(sb.from('messages').select('id').ilike('email', motif)),
        ...(id ? await lire(sb.from('messages').select('id').eq('client_id', id)) : []),
    ].map(m => String(m.id)))]
    for (let i = 0; i < conversations.length; i += 10) {
        const vocaux = await Promise.all(conversations.slice(i, i + 10).map(c => lister(BUCKET_VOCAUX, c)))
        trier(BUCKET_VOCAUX, vocaux.flat(), () => true)
    }

    // ── Suppression ──
    let supprimes = 0
    for (const [bucket, chemins] of aSupprimer) {
        const liste = [...chemins]
        for (let i = 0; i < liste.length; i += 100) {
            const { data, error } = await sb.storage.from(bucket).remove(liste.slice(i, i + 100))
            if (error) throw new Error(`Suppression des pièces impossible : ${error.message}`)
            supprimes += data?.length ?? 0
        }
    }

    // ── Fiches que l'effacement par e-mail ne retire pas ──
    for (const d of miennes) {
        const { error } = await sb.from('nationality_applications')
            .update({ documents_uploaded: lignesDe(d).filter(l => autrui.has(cheminLigne(l))) }).eq('id', d.id as string)
        if (error) throw new Error(`Mise à jour de la demande impossible : ${error.message}`)
    }
    if (id) await lire(sb.from('client_documents').delete().eq('client_id', id).eq('origine', 'client').select('id'))
    const retirer = async (table: string, colonne: 'id' | 'tree_id', ids: string[]) => {
        for (let i = 0; i < ids.length; i += 50) await lire(sb.from(table).delete().in(colonne, ids.slice(i, i + 50)).select('id'), colonne === 'tree_id')
    }
    for (const [table, ids] of fichesTraitees) await retirer(table, 'id', ids)

    // L'arbre se vide avant de disparaître : si la base refuse sa suppression
    // (journal d'audit d'avant la migration 20261223), noms et actes partent
    // quand même, l'effacement continue et le rapport le dit.
    for (const table of ['genealogy_documents', 'persons', 'dossiers']) await retirer(table, 'tree_id', arbres)
    let echecArbre = ''
    try { await retirer('trees', 'id', arbres) } catch (e) { echecArbre = e instanceof Error ? e.message : 'erreur inconnue' }

    return { supprimes, gardes, arbres: arbres.length, echecArbre }
}
