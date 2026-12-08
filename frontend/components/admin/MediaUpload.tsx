'use client'

import { useTranslation, T } from '@/lib/translation'
import { useState, useRef, useCallback } from 'react'
import { Upload, X, CircleNotch as Loader2, Image as ImageIcon, FilmStrip as Film, CheckCircle as CheckCircle2 } from '@phosphor-icons/react';
import Image from 'next/image'
import { cn } from '@/lib/utils'

type MediaType = 'image' | 'video' | 'any'

interface MediaUploadProps {
    value: string
    onChange: (url: string) => void
    bucket?: string
    folder?: string
    className?: string
    accept?: MediaType
    maxSizeMB?: number
    label?: string
    compact?: boolean
}

const ACCEPT_MAP: Record<MediaType, string> = {
    image: 'image/jpeg,image/png,image/webp,image/gif,image/svg+xml',
    video: 'video/mp4,video/webm,video/quicktime',
    any: 'image/jpeg,image/png,image/webp,image/gif,image/svg+xml,video/mp4,video/webm,video/quicktime',
}

const MIME_CHECK: Record<MediaType, (t: string) => boolean> = {
    image: (t) => t.startsWith('image/'),
    video: (t) => t.startsWith('video/'),
    any: (t) => t.startsWith('image/') || t.startsWith('video/'),
}

export function MediaUpload({
    value,
    onChange,
    bucket = 'blog-assets',
    folder = 'media',
    className,
    accept = 'any',
    maxSizeMB = 50,
    label,
    compact = false,
}: MediaUploadProps) {
    const { t } = useTranslation()
    const [uploading, setUploading] = useState(false)
    const [dragOver, setDragOver] = useState(false)
    const [error, setError] = useState('')
    const [progress, setProgress] = useState(0)
    const inputRef = useRef<HTMLInputElement>(null)

    const isVideo = (url: string) => /\.(mp4|webm|mov|avi)$/i.test(url) || url.includes('video')

    const uploadFile = useCallback(async (file: File) => {
        if (!MIME_CHECK[accept](file.type)) {
            const msg = accept === 'image' ? 'Seules les images sont acceptées'
                : accept === 'video' ? 'Seules les vidéos sont acceptées'
                    : 'Images et vidéos uniquement'
            setError(msg)
            return
        }
        if (file.size > maxSizeMB * 1024 * 1024) {
            setError(`Taille maximale: ${maxSizeMB} Mo`)
            return
        }

        setUploading(true)
        setError('')
        setProgress(0)

        try {
            const formData = new FormData()
            formData.append('file', file)
            formData.append('folder', folder)

            const xhr = new XMLHttpRequest()

            xhr.upload.addEventListener('progress', (e) => {
                if (e.lengthComputable) {
                    const percent = Math.round((e.loaded / e.total) * 100)
                    setProgress(percent)
                }
            })

            const uploadPromise = new Promise<string>((resolve, reject) => {
                xhr.onload = () => {
                    if (xhr.status >= 200 && xhr.status < 300) {
                        try {
                            const res = JSON.parse(xhr.responseText)
                            if (res.url) {
                                resolve(res.url)
                            } else {
                                reject(new Error(res.error || 'Erreur inconnue'))
                            }
                        } catch (err) {
                            reject(new Error('Format de réponse invalide'))
                        }
                    } else {
                        try {
                            const res = JSON.parse(xhr.responseText)
                            reject(new Error(res.error || `Erreur d'upload: ${xhr.status}`))
                        } catch (err) {
                            reject(new Error(`Erreur d'upload: ${xhr.status}`))
                        }
                    }
                }
                xhr.onerror = () => reject(new Error('Erreur réseau réseau'))
                xhr.open('POST', '/api/upload/blog')
                xhr.send(formData)
            })

            const publicUrl = await uploadPromise
            setProgress(100)
            onChange(publicUrl)
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Upload échoué'
            setError(message)
        } finally {
            setTimeout(() => {
                setUploading(false)
                setProgress(0)
            }, 500)
        }
    }, [folder, onChange, accept, maxSizeMB])

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (file) uploadFile(file)
        if (e.target) e.target.value = ''
    }

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault()
        setDragOver(false)
        const file = e.dataTransfer.files[0]
        if (file) uploadFile(file)
    }

    const removeMedia = () => {
        onChange('')
        setError('')
    }

    // Compact inline insertion button (for content body)
    if (compact) {
        return (
            <div className={cn('inline-flex items-center', className)}>
                <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    disabled={uploading}
                    className={cn(
                        'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors',
                        'bg-panel-badge border border-panel-border text-panel-muted hover:text-panel-heading hover:border-panel-border-strong',
                        uploading && 'pointer-events-none opacity-60'
                    )}
                >
                    {uploading ? (
                        <Loader2 size={14} className="animate-spin" />
                    ) : accept === 'video' ? (
                        <Film size={14} />
                    ) : (
                        <ImageIcon size={14} />
                    )}
                    {uploading ? 'Upload...' : label || (accept === 'video' ? 'Vidéo' : accept === 'image' ? 'Image' : 'Média')}
                </button>
                <input
                    ref={inputRef}
                    type="file"
                    accept={ACCEPT_MAP[accept]}
                    onChange={handleFileSelect}
                    className="hidden"
                />
                {error && <span className="ml-2 text-xs text-panel-retard">{error}</span>}
            </div>
        )
    }

    return (
        <div className={cn('space-y-2', className)}>
            {label && <label className="text-xs font-medium text-panel-muted mb-1 block">{label}</label>}

            {value ? (
                // Preview
                <div className="relative rounded-2xl overflow-hidden border border-panel-border group">
                    <div className="relative w-full h-48">
                        {isVideo(value) ? (
                            <video
                                src={value}
                                className="w-full h-full object-cover"
                                muted
                                playsInline
                                preload="metadata"
                            />
                        ) : (
                            <Image src={value} alt={t("Preview")} fill className="object-cover" />
                        )}
                    </div>
                    <div className="absolute inset-0 bg-panel-bg opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                        <button
                            type="button"
                            onClick={() => inputRef.current?.click()}
                            className="px-4 py-2 rounded-xl bg-panel-active text-panel-heading text-xs font-medium  hover:bg-panel-hover transition-colors"
                        >
                            <T>Changer</T>
                        </button>
                        <button
                            type="button"
                            onClick={removeMedia}
                            className="p-2 rounded-xl bg-panel-badge text-panel-retard hover:bg-panel-hover transition-colors"
                            title={t("Supprimer")}
                        >
                            <X size={16} />
                        </button>
                    </div>
                    <div className="absolute top-3 right-3">
                        <div className="w-6 h-6 rounded-full bg-panel-action flex items-center justify-center">
                            <CheckCircle2 size={14} className="text-panel-on-action" />
                        </div>
                    </div>
                    {isVideo(value) && (
                        <div className="absolute top-3 left-3 px-2 py-1 rounded-lg bg-panel-bg text-xs text-panel-heading font-medium flex items-center gap-1">
                            <Film size={10} /> Vidéo
                        </div>
                    )}
                </div>
            ) : (
                // Upload zone
                <div
                    onDragOver={e => { e.preventDefault(); setDragOver(true) }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={handleDrop}
                    onClick={() => inputRef.current?.click()}
                    className={cn(
                        'relative flex flex-col items-center justify-center p-8 rounded-2xl border-2 border-dashed cursor-pointer transition-colors',
                        dragOver
                            ? 'border-panel-accent bg-panel-badge'
                            : 'border-panel-border hover:border-panel-border-strong bg-panel-badge',
                        uploading && 'pointer-events-none opacity-60'
                    )}
                >
                    {uploading ? (
                        <div className="flex flex-col items-center gap-3 w-full">
                            <Loader2 size={32} className="animate-spin text-panel-accent" />
                            <div className="w-full max-w-[200px] h-1.5 bg-panel-badge rounded-full overflow-hidden">
                                <div
                                    className="bg-panel-alt h-full    rounded-full transition-colors duration-500"
                                    style={{ width: `${progress}%` }}
                                />
                            </div>
                            <p className="text-xs text-panel-muted font-medium"><T>Upload en cours...</T></p>
                        </div>
                    ) : (
                        <>
                            <div className="w-14 h-14 rounded-2xl bg-panel-badge border border-panel-border flex items-center justify-center mb-4">
                                {accept === 'video' ? (
                                    <Film size={24} className="text-panel-muted" />
                                ) : (
                                    <Upload size={24} className="text-panel-muted" />
                                )}
                            </div>
                            <p className="text-sm font-medium text-panel-heading mb-1">
                                <T>{accept === 'video' ? 'Glissez une vidéo ici' : accept === 'image' ? 'Glissez une image ici' : 'Glissez un fichier ici'}</T>
                            </p>
                            <p className="text-xs text-panel-muted  "><T>ou cliquez pour parcourir</T></p>
                            <p className="text-xs text-panel-faint mt-2">
                                {accept === 'video' ? 'MP4, WebM, MOV' : accept === 'image' ? 'JPG, PNG, WebP, GIF' : 'Images & Vidéos'}
                                {' '}-Max {maxSizeMB} Mo
                            </p>
                        </>
                    )}
                </div>
            )}

            {error && (
                <p className="text-xs text-panel-retard font-medium">{error}</p>
            )}

            <input
                ref={inputRef}
                type="file"
                accept={ACCEPT_MAP[accept]}
                onChange={handleFileSelect}
                className="hidden"
                aria-label={t("Sélectionner un fichier")}
            />
        </div>
    )
}
