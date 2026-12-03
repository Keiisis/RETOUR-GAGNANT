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
export const Moins = (p: Props) => <Trace {...p} d="M4.5 10h11" />;
export const Loupe = (p: Props) => <Trace {...p} d="M13.5 8.5a5 5 0 1 1-10 0 5 5 0 0 1 10 0zM12.2 12.2L16 16" />;
/** Sac de boutique (panier). */
export const Sac = (p: Props) => <Trace {...p} d="M4.5 7h11l-.8 9.2a1 1 0 0 1-1 .8H6.3a1 1 0 0 1-1-.8zM7.5 7V5.5a2.5 2.5 0 0 1 5 0V7" />;
export const Telephone = (p: Props) => <Trace {...p} d="M5.2 3.5h2.3l1.2 3.2-1.6 1.1a8 8 0 0 0 4.1 4.1l1.1-1.6 3.2 1.2v2.3a1.5 1.5 0 0 1-1.6 1.5C8.6 14.9 5.1 11.4 3.7 5.1a1.5 1.5 0 0 1 1.5-1.6z" />;
/** Bulle de message (WhatsApp, écrire). */
export const Bulle = (p: Props) => <Trace {...p} d="M5.5 4h9A1.5 1.5 0 0 1 16 5.5v6a1.5 1.5 0 0 1-1.5 1.5H9.5L6 16v-3h-.5A1.5 1.5 0 0 1 4 11.5v-6A1.5 1.5 0 0 1 5.5 4z" />;
export const Visio = (p: Props) => <Trace {...p} d="M5 5h6.5A1.5 1.5 0 0 1 13 6.5v7a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 5 5zM13 9l3.5-2v6L13 11" />;
/** Repère de lieu (adresse, itinéraire). */
export const Repere = (p: Props) => <Trace {...p} d="M10 17s-5-4.8-5-8.5a5 5 0 0 1 10 0C15 12.2 10 17 10 17zM11.7 8.5a1.7 1.7 0 1 1-3.4 0 1.7 1.7 0 0 1 3.4 0z" />;
export const Mail = (p: Props) => <Trace {...p} d="M3.5 5.5h13v9h-13zM3.5 6l6.5 5 6.5-5" />;
export const Horloge = (p: Props) => <Trace {...p} d="M16.5 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM10 6.5V10l2.5 1.5" />;
export const Calendrier = (p: Props) => <Trace {...p} d="M4 5.5h12V16H4zM4 8.5h12M7 3.5v3M13 3.5v3" />;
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

// Séjours & navettes (02/12/2026) : équipements, fiche appartement, partage.
export const Wifi = (p: Props) => <Trace {...p} d="M3 8a10 10 0 0 1 14 0M5.5 10.8a6.5 6.5 0 0 1 9 0M8 13.6a3 3 0 0 1 4 0M10 16.2h.01" />;
/** Climatisation. */
export const Flocon = (p: Props) => <Trace {...p} d="M10 3v14M4 6.5l12 7M16 6.5l-12 7M8 4.5l2 1.5 2-1.5M8 15.5l2-1.5 2 1.5" />;
/** Cuisine équipée. */
export const Marmite = (p: Props) => <Trace {...p} d="M3.5 9h13M5 9v5.5A1.5 1.5 0 0 0 6.5 16h7a1.5 1.5 0 0 0 1.5-1.5V9M2.5 9H5M15 9h2.5M8 6.5V5M12 6.5V5" />;
/** Parking. */
export const Voiture = (p: Props) => <Trace {...p} d="M4 13v-3l1.6-3.5A1.5 1.5 0 0 1 7 5.5h6a1.5 1.5 0 0 1 1.4 1L16 10v3M3.5 10h13M3.5 13h13v2h-13zM6 15v1.5M14 15v1.5" />;
/** Télévision. */
export const Ecran = (p: Props) => <Trace {...p} d="M3 5h14v9H3zM7.5 17h5M10 14v3" />;
/** Électricité, groupe électrogène. */
export const Eclair = (p: Props) => <Trace {...p} d="M11 2.5L4.5 11h5l-1 6.5L15.5 9h-5z" />;
/** Sécurité, gardiennage. */
export const Bouclier = (p: Props) => <Trace {...p} d="M10 3l6 2.2v4.3c0 3.7-2.6 6.3-6 7.5-3.4-1.2-6-3.8-6-7.5V5.2z" />;
/** Chambre. */
export const Lit = (p: Props) => <Trace {...p} d="M2.5 5v11M2.5 12.5h15V16M17.5 12.5V10a2 2 0 0 0-2-2H9v4.5M7.4 10a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 0 1 2.8 0z" />;
/** Salle de bain. */
export const Bain = (p: Props) => <Trace {...p} d="M3 10h14v1.5a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4zM5 10V5a1.5 1.5 0 0 1 3 0M6 15.5L5 17M14 15.5l1 1.5" />;
/** Surface (plan). */
export const Plan = (p: Props) => <Trace {...p} d="M3.5 3.5h13v13h-13zM10 3.5v6h6.5M3.5 12H7" />;
/** Voyageurs, capacité. */
export const Personnes = (p: Props) => <Trace {...p} d="M10 6.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM2.5 16a5 5 0 0 1 10 0M13 4.3a2.5 2.5 0 0 1 0 4.4M14.5 11.5a5 5 0 0 1 3 4.5" />;
export const Bus = (p: Props) => <Trace {...p} d="M4.5 3.5h11a1 1 0 0 1 1 1V14h-13V4.5a1 1 0 0 1 1-1zM3.5 9h13M6 14v2M14 14v2M6.5 11.5h.01M13.5 11.5h.01" />;
export const Partager = (p: Props) => <Trace {...p} d="M16.5 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM7.5 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM16.5 15a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM7.3 9.1l5.4-3.2M7.3 10.9l5.4 3.2" />;
export const Copier = (p: Props) => <Trace {...p} d="M7 7h9v9H7zM13 7V4H4v9h3" />;
/** Plein écran. */
export const Agrandir = (p: Props) => <Trace {...p} d="M3.5 8V3.5H8M12 3.5h4.5V8M16.5 12v4.5H12M8 16.5H3.5V12" />;

// Caractéristiques des appartements et des bus (03/12/2026), même trait.
export const Canape = (p: Props) => <Trace {...p} d="M4.5 9V6.5a1.5 1.5 0 0 1 1.5-1.5h8a1.5 1.5 0 0 1 1.5 1.5V9M3 10.5a1.5 1.5 0 0 1 3 0V12h8v-1.5a1.5 1.5 0 0 1 3 0V15H3zM5 15v1.5M15 15v1.5" />;
export const LaveLinge = (p: Props) => <Trace {...p} d="M4.5 3h11v14h-11zM4.5 6h11M7 4.5h.01M13.2 11.5a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 0 1 6.4 0z" />;
export const Linge = (p: Props) => <Trace {...p} d="M3.5 7.5h13v3h-13zM3.5 10.5h13v3h-13zM3.5 13.5h13v2.5h-13zM6 7.5V5.5h8v2" />;
export const Balcon = (p: Props) => <Trace {...p} d="M6 9V4.5h8V9M3 9h14M4.5 9v7M8 9v7M12 9v7M15.5 9v7M3 16h14" />;
export const Prise = (p: Props) => <Trace {...p} d="M7.5 3v3.5M12.5 3v3.5M5.5 6.5h9v3a4.5 4.5 0 0 1-9 0zM10 14v3.5" />;
export const Valise = (p: Props) => <Trace {...p} d="M3.5 7h13v9h-13zM7.5 7V4.5h5V7M7.5 7v9M12.5 7v9" />;
export const Siege = (p: Props) => <Trace {...p} d="M6.5 3.5l1.5 8.5h6M8 12l-.5 4.5M13.5 12l1 4.5M8 7.5h4" />;
export const Accessible = (p: Props) => <Trace {...p} d="M10 3.5h.01M10 6v5h4l1.5 4.5M10 8.5h3.5M7.2 9.2a4.5 4.5 0 1 0 6.3 5.6" />;
export const Goutte = (p: Props) => <Trace {...p} d="M10 3s-5 5.6-5 9a5 5 0 0 0 10 0c0-3.4-5-9-5-9z" />;
/** Caractéristique sans picto dédié : un point neutre, rien de plus. */
export const Point = (p: Props) => <Trace {...p} d="M11.5 10a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z" />;
