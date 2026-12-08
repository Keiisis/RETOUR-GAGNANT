// Pictos au trait des panneaux (phase 2 unslop, 08/12) : 16 px, trait 1,5,
// couleur du texte. Même dessin que les maquettes validées par Kevin
// (commun.js) ; aucun pack d'icônes.

type Props = { className?: string; taille?: number }

function Trace({ d, className, taille = 16, enfants }: Props & { d?: string; enfants?: React.ReactNode }) {
    return (
        <svg viewBox="0 0 16 16" width={taille} height={taille} fill="none" stroke="currentColor" strokeWidth="1.5"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
            {d ? <path d={d} /> : enfants}
        </svg>
    )
}

export const PTableau = (p: Props) => <Trace {...p} enfants={<><rect x="2" y="2" width="5" height="5" rx="1" /><rect x="9" y="2" width="5" height="5" rx="1" /><rect x="2" y="9" width="5" height="5" rx="1" /><rect x="9" y="9" width="5" height="5" rx="1" /></>} />
export const PDossier = (p: Props) => <Trace {...p} d="M2 4.5A1.5 1.5 0 0 1 3.5 3H6l1.5 1.5h5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" />
export const PCalendrier = (p: Props) => <Trace {...p} enfants={<><rect x="2" y="3" width="12" height="11" rx="1.5" /><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" /></>} />
export const PArgent = (p: Props) => <Trace {...p} enfants={<><rect x="1.5" y="4" width="13" height="8" rx="1.5" /><circle cx="8" cy="8" r="1.75" /></>} />
export const PMessage = (p: Props) => <Trace {...p} d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" />
export const PSite = (p: Props) => <Trace {...p} enfants={<><circle cx="8" cy="8" r="6" /><path d="M2 8h12M8 2c1.8 2 1.8 10 0 12M8 2c-1.8 2-1.8 10 0 12" /></>} />
export const PReglage = (p: Props) => <Trace {...p} enfants={<><path d="M3 4h6M12 4h1M3 12h1M7 12h6M3 8h3M9 8h4" /><circle cx="10.5" cy="4" r="1.5" /><circle cx="5.5" cy="12" r="1.5" /><circle cx="7.5" cy="8" r="1.5" /></>} />
export const PLoupe = (p: Props) => <Trace {...p} enfants={<><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></>} />
export const PChevron = (p: Props) => <Trace {...p} d="m4.5 6 3.5 3.5L11.5 6" />
export const PLune = (p: Props) => <Trace {...p} d="M13 9.5A5.5 5.5 0 1 1 6.5 3a4.5 4.5 0 0 0 6.5 6.5z" />
export const PSoleil = (p: Props) => <Trace {...p} enfants={<><circle cx="8" cy="8" r="3" /><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1" /></>} />
export const PCloche = (p: Props) => <Trace {...p} d="M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3zM6.5 14h3" />
export const PSortie = (p: Props) => <Trace {...p} d="M6 2.5H3.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H6M10.5 11 13.5 8l-3-3M13.5 8H6" />
export const POutils = (p: Props) => <Trace {...p} d="M9.5 3a3 3 0 0 0 3.6 3.9L7 13a1.4 1.4 0 0 1-2-2l6.1-6.1A3 3 0 0 0 9.5 3z" />
export const PPersonne = (p: Props) => <Trace {...p} enfants={<><circle cx="8" cy="5.5" r="2.5" /><path d="M3 13.5a5 5 0 0 1 10 0" /></>} />
export const PTri = (p: Props) => <Trace {...p} d="M8 3.5v9M5 9.5l3 3 3-3" />
export const PCroix = (p: Props) => <Trace {...p} d="m4 4 8 8M12 4l-8 8" />
export const PPlus = (p: Props) => <Trace {...p} d="M8 3v10M3 8h10" />
export const PFleche = (p: Props) => <Trace {...p} d="M3 8h10M9 4l4 4-4 4" />
export const PRetour = (p: Props) => <Trace {...p} d="M13 8H3M7 4 3 8l4 4" />
export const PExport = (p: Props) => <Trace {...p} d="M8 2v8M5 7l3 3 3-3M3 12.5h10" />
export const PCoche = (p: Props) => <Trace {...p} d="m3 8.5 3 3 7-7" />
