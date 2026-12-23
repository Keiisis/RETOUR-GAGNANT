import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import JSZip from 'jszip'
import { requireStaff } from '@/lib/api-guard'
import { lireLigneDocument } from '@/lib/nationality-docs'
import { mettreALaCorbeille } from '@/lib/nationality-corbeille'

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_ROLE_KEY || '',
)
const BUCKET = 'nationality_documents'

// Reconstitue la vraie extension d'un fichier à partir de ses octets magiques.
async function sniffExt(buf: ArrayBuffer): Promise<string | null> {
    const head = new Uint8Array(buf).subarray(0, 8)
    const hex = Array.from(head.subarray(0, 4)).map(x => x.toString(16).padStart(2, '0')).join('')
    if (hex.startsWith('25504446')) return 'pdf'
    if (hex.startsWith('89504e47')) return 'png'
    if (hex.startsWith('ffd8ff')) return 'jpg'
    if (hex.startsWith('474946')) return 'gif'
    if (hex.startsWith('d0cf11e0')) return 'xls'
    if (hex.startsWith('504b0304')) {
        try {
            const z = await JSZip.loadAsync(buf)
            const names = Object.keys(z.files)
            if (names.some(n => n.startsWith('xl/'))) return 'xlsx'
            if (names.some(n => n.startsWith('word/'))) return 'docx'
            if (names.some(n => n.startsWith('ppt/'))) return 'pptx'
            return 'zip'
        } catch { return 'zip' }
    }
    return null
}

const typeOf = (ext: string) =>
    ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext) ? 'image'
        : ext === 'pdf' ? 'pdf'
            : ['xls', 'xlsx', 'csv', 'ods'].includes(ext) ? 'sheet'
                : ['doc', 'docx', 'odt', 'rtf'].includes(ext) ? 'word'
                    : 'file'

function parseLine(line: string): { label: string; path: string } | null {
    const lu = lireLigneDocument(line)
    if (!lu?.ok) return null
    return { label: lu.label, path: lu.path }
}

// GET : liste les pièces + RÉPARE les « .bin » (rename storage + DB) et renvoie
// des URLs signées. Utilisé par le gestionnaire de fichiers de l'édition.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const garde = await requireStaff(request, 'agent')
    if (!garde.ok) return garde.response!
    const { id } = await params

    const { data: app } = await supabase
        .from('nationality_applications')
        .select('documents_uploaded')
        .eq('id', id).maybeSingle()
    if (!app) return NextResponse.json({ error: 'Dossier introuvable' }, { status: 404 })

    const lines = Array.isArray(app.documents_uploaded) ? [...(app.documents_uploaded as string[])] : []
    let mutated = false

    const docs: Array<{ index: number; label: string; path: string; ext: string; type: string; url: string | null }> = []
    for (let i = 0; i < lines.length; i++) {
        const p = parseLine(lines[i])
        if (!p) continue
        let path = p.path
        let ext = (path.split('.').pop() || '').toLowerCase()

        // Réparation « .bin » : on télécharge, on sniff, on renomme.
        if (ext === 'bin') {
            try {
                const { data: file } = await supabase.storage.from(BUCKET).download(path)
                if (file) {
                    const sniffed = await sniffExt(await file.arrayBuffer())
                    if (sniffed && sniffed !== 'bin') {
                        const newPath = path.replace(/\.bin$/i, '.' + sniffed)
                        const { error: mvErr } = await supabase.storage.from(BUCKET).move(path, newPath)
                        if (!mvErr) {
                            lines[i] = lines[i].replace(path, newPath)
                            path = newPath; ext = sniffed; mutated = true
                        }
                    }
                }
            } catch { /* on garde .bin si la réparation échoue */ }
        }

        const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600)
        docs.push({ index: i, label: p.label, path, ext, type: typeOf(ext), url: signed?.signedUrl || null })
    }

    if (mutated) {
        // Le fichier a déjà été renommé dans le stockage : si la base n'est pas
        // mise à jour, la ligne pointe vers un chemin qui n'existe plus.
        const { error: majErr } = await supabase.from('nationality_applications').update({ documents_uploaded: lines }).eq('id', id)
        if (majErr) console.error('[nationalite/documents GET] réparation .bin non enregistrée :', majErr.message)
    }

    return NextResponse.json({ documents: docs })
}

// PATCH : remplace le FICHIER d'une pièce en conservant son libellé + sa
// position ; { oldPath, newPath }. L'ancien fichier part en corbeille.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const garde = await requireStaff(request, 'agent')
    if (!garde.ok) return garde.response!
    const { id } = await params
    const body = await request.json().catch(() => ({}))
    const oldPath = String(body.oldPath || '')
    const newPath = String(body.newPath || '')
    if (!oldPath.startsWith('nat-') || !newPath.startsWith('nat-')) {
        return NextResponse.json({ error: 'Chemins invalides' }, { status: 400 })
    }

    const { data: app } = await supabase
        .from('nationality_applications')
        .select('email, documents_uploaded')
        .eq('id', id).maybeSingle()
    if (!app) return NextResponse.json({ error: 'Dossier introuvable' }, { status: 404 })

    const lines = Array.isArray(app.documents_uploaded) ? (app.documents_uploaded as string[]) : []
    let replaced = false
    const updated = lines.map(l => {
        if (l.includes(oldPath)) { replaced = true; return l.replace(oldPath, newPath) }
        return l
    })
    if (!replaced) return NextResponse.json({ error: 'Pièce introuvable' }, { status: 404 })

    // Base d'abord, stockage ensuite : l'ancien ordre supprimait le fichier
    // puis ignorait l'échec de l'écriture — la pièce pointait vers un fichier
    // effacé et la réponse annonçait un succès.
    const { error: majErr } = await supabase.from('nationality_applications').update({ documents_uploaded: updated }).eq('id', id)
    if (majErr) return NextResponse.json({ error: majErr.message }, { status: 500 })
    await mettreALaCorbeille(supabase, [oldPath], app.email, id)   // ancien fichier récupérable
    return NextResponse.json({ success: true })
}

// DELETE ?path=… : retire une pièce (ligne DB ; fichier en corbeille).
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const garde = await requireStaff(request, 'agent')
    if (!garde.ok) return garde.response!
    const { id } = await params
    const path = request.nextUrl.searchParams.get('path') || ''
    if (!path.startsWith('nat-')) return NextResponse.json({ error: 'Chemin invalide' }, { status: 400 })

    const { data: app } = await supabase
        .from('nationality_applications')
        .select('email, documents_uploaded')
        .eq('id', id).maybeSingle()
    if (!app) return NextResponse.json({ error: 'Dossier introuvable' }, { status: 404 })

    const lines = Array.isArray(app.documents_uploaded) ? (app.documents_uploaded as string[]) : []
    const kept = lines.filter(l => !l.includes(path))
    // Base d'abord : un échec ne doit pas laisser une ligne vers un fichier effacé.
    const { error: majErr } = await supabase.from('nationality_applications').update({ documents_uploaded: kept }).eq('id', id)
    if (majErr) return NextResponse.json({ error: majErr.message }, { status: 500 })
    await mettreALaCorbeille(supabase, [path], app.email, id)

    return NextResponse.json({ success: true, removed: lines.length - kept.length })
}
