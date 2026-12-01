// Pictos au trait du site public (01/12/2026).
// Kevin refuse les packs d'icônes (Lucide, Phosphor, Solar) : ces tracés
// suffisent aux pages refaites. Taille 18, trait 1,75, couleur du texte.

type Props = { className?: string; taille?: number };

function Trace({ d, className, taille = 18, plein = false }: Props & { d: string; plein?: boolean }) {
    return (
        <svg viewBox="0 0 20 20" width={taille} height={taille} fill={plein ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
            <path d={d} />
        </svg>
    );
}

export const Fleche = (p: Props) => <Trace {...p} d="M4 10h12M11 5l5 5-5 5" />;
export const Chevron = (p: Props) => <Trace {...p} d="M5 8l5 5 5-5" />;
export const Coche = (p: Props) => <Trace {...p} d="M4.5 10.5l3.5 3.5 7.5-8" />;
export const Croix = (p: Props) => <Trace {...p} d="M5.5 5.5l9 9M14.5 5.5l-9 9" />;
export const Plus = (p: Props) => <Trace {...p} d="M10 4.5v11M4.5 10h11" />;
/** Étoile de note : pleine (note atteinte) ou au trait. */
export const Etoile = ({ plein = false, ...p }: Props & { plein?: boolean }) => (
    <Trace {...p} plein={plein} d="M10 2.8l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.1l5-.7z" />
);
/** Indicateur de chargement (cercle qui tourne ; figé si « réduire les animations »). */
export const Rotation = ({ className = '', taille = 16 }: Props) => (
    <span
        aria-hidden
        style={{ width: taille, height: taille }}
        className={`inline-block shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none ${className}`}
    />
);
