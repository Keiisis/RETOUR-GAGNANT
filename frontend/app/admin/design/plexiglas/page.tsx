'use client'

import { useState, useEffect, useCallback } from 'react'
import { Download, CircleNotch as Loader2, ArrowClockwise as RefreshCw, ArrowLeft, Eye, ArrowsOut as Maximize2, ArrowsIn as Minimize2 } from '@phosphor-icons/react';
import Link from 'next/link'
import { generatePlexiglasSVG, downloadPlexiglasSVG } from '@/lib/svg-plexiglas-generator'

/* ═══════════════════════════════════════════════════════
   Styles CSS-in-JS pour le rendu 3D réaliste plexiglas
   ═══════════════════════════════════════════════════════ */

const WALL_BG = `
  radial-gradient(ellipse at 50% 30%, #d4cfc6 0%, #b8b0a4 40%, #8a8074 100%)
`

const mockupContainerStyle: React.CSSProperties = {
    perspective: '1800px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '50px 30px',
    background: WALL_BG,
    minHeight: '700px',
    position: 'relative',
    overflow: 'hidden',
}

/* Légère texture mur */
const wallOverlayStyle: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    background: `url("data:image/svg+xml,%3Csvg width='6' height='6' xmlns='http://www.w3.org/2000/svg'%3E%3Crect width='6' height='6' fill='%23a09888' opacity='0.08'/%3E%3Crect x='0' y='0' width='3' height='3' fill='%23b0a898' opacity='0.06'/%3E%3C/svg%3E")`,
    pointerEvents: 'none',
}

/* Panneau plexiglas 3D */
const panelWrapperStyle: React.CSSProperties = {
    position: 'relative',
    transformStyle: 'preserve-3d',
    transform: 'rotateY(-2deg) rotateX(1deg)',
    transition: 'transform 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94)',
}

/* Ombre murale (projetée derrière le panneau) */
const wallShadowStyle: React.CSSProperties = {
    position: 'absolute',
    inset: '15px -5px -20px -5px',
    background: 'rgba(0,0,0,0.35)',
    borderRadius: '8px',
    filter: 'blur(25px)',
    transform: 'translateZ(-30px) scaleY(1.02)',
    zIndex: 0,
}

/* Épaisseur du plexiglas (bord 3D) */
const edgeStyle: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    border: '3px solid rgba(255,255,255,0.25)',
    borderRadius: '4px',
    boxShadow: `
        inset 0 0 0 1px rgba(255,255,255,0.15),
        0 0 1px rgba(0,0,0,0.3),
        4px 4px 0 rgba(0,0,0,0.08),
        6px 6px 0 rgba(0,0,0,0.05),
        8px 8px 0 rgba(0,0,0,0.03)
    `,
    pointerEvents: 'none',
    zIndex: 3,
}

/* Reflet de surface (glossy highlight) */
const glossStyle: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    background: `
        linear-gradient(
            135deg,
            rgba(255,255,255,0.35) 0%,
            rgba(255,255,255,0.12) 20%,
            rgba(255,255,255,0) 45%,
            rgba(255,255,255,0) 55%,
            rgba(255,255,255,0.05) 75%,
            rgba(255,255,255,0.15) 100%
        )
    `,
    pointerEvents: 'none',
    zIndex: 4,
}

/* Reflet lumineux ponctuel (comme une lumière de studio) */
const spotlightStyle: React.CSSProperties = {
    position: 'absolute',
    top: '5%',
    left: '15%',
    width: '50%',
    height: '25%',
    background: 'radial-gradient(ellipse, rgba(255,255,255,0.25) 0%, rgba(255,255,255,0) 70%)',
    pointerEvents: 'none',
    zIndex: 5,
    borderRadius: '50%',
}

/* Micro-reflet vertical (bord gauche du verre) */
const edgeGlintStyle: React.CSSProperties = {
    position: 'absolute',
    top: '8%',
    left: 0,
    width: '2px',
    height: '60%',
    background: 'linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.4) 30%, rgba(255,255,255,0.5) 50%, rgba(255,255,255,0.2) 80%, rgba(255,255,255,0) 100%)',
    pointerEvents: 'none',
    zIndex: 6,
}

export default function PlexiglasPage() {
    const [svgContent, setSvgContent] = useState<string>('')
    const [loading, setLoading] = useState(true)
    const [downloading, setDownloading] = useState(false)
    const [fullscreen, setFullscreen] = useState(false)
    const [hovered, setHovered] = useState(false)

    const loadPreview = useCallback(async () => {
        setLoading(true)
        try {
            const svg = await generatePlexiglasSVG()
            setSvgContent(svg)
        } catch (e) {
            console.error('[Plexiglas] Erreur preview:', e)
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { loadPreview() }, [loadPreview])

    const handleDownload = async () => {
        setDownloading(true)
        try { await downloadPlexiglasSVG() } finally { setDownloading(false) }
    }

    const panelDynStyle: React.CSSProperties = {
        ...panelWrapperStyle,
        transform: hovered
            ? 'rotateY(0deg) rotateX(0deg) scale(1.02)'
            : 'rotateY(-2deg) rotateX(1deg)',
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center gap-4 flex-wrap">
                <Link href="/admin/design" aria-label="Retour aux supports imprimés"
                    className="w-10 h-10 rounded-xl bg-panel-badge border border-panel-border flex items-center justify-center hover:bg-panel-hover hover:border-panel-border-strong transition-colors">
                    <ArrowLeft size={18} className="text-panel-muted" />
                </Link>
                <div className="flex-1 min-w-0">
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Mockup plexiglas 3D</h1>
                    <p className="text-sm text-panel-muted">80cm &times; 120cm &mdash; Rendu r&eacute;aliste &mdash; SVG vectoriel pour d&eacute;coupe CNC</p>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                    <button onClick={loadPreview} disabled={loading}
                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-panel-surface border border-panel-border text-panel-text hover:bg-panel-hover transition-colors text-sm font-medium disabled:opacity-50">
                        <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                        Rafra&icirc;chir
                    </button>
                    <button onClick={() => setFullscreen(!fullscreen)}
                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-panel-surface border border-panel-border text-panel-text hover:bg-panel-hover transition-colors text-sm font-medium">
                        {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                        {fullscreen ? 'R\u00e9duire' : 'Plein \u00e9cran'}
                    </button>
                    <button onClick={handleDownload} disabled={downloading || loading}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-panel-action text-panel-on-action font-medium text-sm hover:bg-panel-action-hover transition-colors disabled:opacity-50 shadow-lg ">
                        {downloading ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                        T&eacute;l&eacute;charger SVG
                    </button>
                </div>
            </div>

            {/* Infos techniques */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                    { label: 'Dimensions', value: '80 \u00d7 120 cm', sub: '800 \u00d7 1200 mm' },
                    { label: 'Format', value: 'SVG Vectoriel', sub: '\u00c9ditable Illustrator' },
                    { label: 'D\u00e9coupe', value: 'Contour dor\u00e9', sub: 'CNC / Laser' },
                    { label: 'Forme', value: 'Rectangle + Arche', sub: 'Rayon 400mm' },
                ].map(info => (
                    <div key={info.label} className="rounded-xl bg-panel-surface border border-panel-border p-4">
                        <p className="text-xs text-panel-muted   font-medium">{info.label}</p>
                        <p className="text-panel-heading font-medium text-sm mt-1">{info.value}</p>
                        <p className="text-panel-muted text-xs mt-0.5">{info.sub}</p>
                    </div>
                ))}
            </div>

            {/* ═══════════════════════════════════════
               PREVIEW 3D RÉALISTE
               ═══════════════════════════════════════ */}
            <div className={`relative rounded-2xl border border-panel-border overflow-hidden transition-colors ${
                fullscreen ? 'fixed inset-4 z-50' : ''
            }`}>
                {/* Label flottant */}
                <div className="absolute top-4 left-4 z-20 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-panel-bg  border border-panel-border">
                    <Eye size={14} className="text-panel-accent" />
                    <span className="text-xs text-panel-text font-medium">Rendu 3D &mdash; Mockup Plexiglas R.G.B</span>
                </div>

                {fullscreen && (
                    <button onClick={() => setFullscreen(false)}
                        className="absolute top-4 right-4 z-20 p-2 rounded-lg bg-panel-bg  border border-panel-border text-panel-text hover:text-panel-heading transition-colors">
                        <Minimize2 size={18} />
                    </button>
                )}

                {loading ? (
                    <div className="flex flex-col items-center justify-center py-40 gap-4" style={{ background: WALL_BG }}>
                        <Loader2 size={32} className="animate-spin text-panel-on-action" />
                        <p className="text-panel-faint text-sm font-medium">G&eacute;n&eacute;ration du mockup plexiglas...</p>
                    </div>
                ) : (
                    <div style={mockupContainerStyle} className={fullscreen ? 'min-h-screen' : ''}>
                        {/* Texture mur */}
                        <div style={wallOverlayStyle} />

                        {/* Panneau 3D */}
                        <div
                            style={panelDynStyle}
                            onMouseEnter={() => setHovered(true)}
                            onMouseLeave={() => setHovered(false)}
                        >
                            {/* Ombre murale */}
                            <div style={wallShadowStyle} />

                            {/* SVG du plexiglas */}
                            <div
                                style={{
                                    position: 'relative',
                                    zIndex: 2,
                                    maxWidth: fullscreen ? '450px' : '360px',
                                    width: '100%',
                                }}
                                dangerouslySetInnerHTML={{ __html: svgContent }}
                            />

                            {/* Épaisseur 3D (bord du verre) */}
                            <div style={edgeStyle} />

                            {/* Reflet glossy */}
                            <div style={glossStyle} />

                            {/* Spot lumineux */}
                            <div style={spotlightStyle} />

                            {/* Reflet arête gauche */}
                            <div style={edgeGlintStyle} />
                        </div>
                    </div>
                )}
            </div>

            {/* Notes production */}
            <div className="rounded-xl bg-panel-surface border border-panel-border-strong p-4">
                <p className="text-panel-accent font-medium text-sm mb-2">&#x1F4D0; Notes pour l&apos;imprimeur</p>
                <ul className="text-panel-muted text-xs space-y-1 list-disc list-inside">
                    <li>Le <strong className="text-panel-heading">contour dor&eacute; ext&eacute;rieur</strong> est le trait de d&eacute;coupe CNC/laser</li>
                    <li>Tous les textes sont en <strong className="text-panel-heading">vectoriel pur</strong> &mdash; &eacute;ditables dans Illustrator</li>
                    <li>Le logo et QR code sont embarqu&eacute;s en base64 &mdash; pas de fichiers externes</li>
                    <li>Dimensions exactes : <strong className="text-panel-heading">800mm &times; 1200mm</strong> (1 unit&eacute; SVG = 1mm)</li>
                    <li>Police : <strong className="text-panel-heading">Montserrat</strong> (Google Fonts) &mdash; installer en local si n&eacute;cessaire</li>
                    <li>Le rendu 3D ci-dessus est une <strong className="text-panel-heading">simulation visuelle</strong> &mdash; le fichier SVG t&eacute;l&eacute;charg&eacute; est un fichier vectoriel plat</li>
                </ul>
            </div>
        </div>
    )
}
