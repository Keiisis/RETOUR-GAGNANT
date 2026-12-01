'use client'

// Pages anglaises indexables (app/en) : anglais dès le rendu serveur, dictionnaire statique seulement.
import en from './dict/en.json'
import { TranslationProvider } from './TranslationProvider'

export function EnProvider({ children }: { children: React.ReactNode }) {
    return <TranslationProvider forcedLang="en" initialDict={en}>{children}</TranslationProvider>
}
