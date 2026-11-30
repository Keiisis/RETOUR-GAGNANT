import type { Metadata } from 'next';
import BehanzinHeritage from '@/components/home/BehanzinHeritage';

// Récit complet du roi Béhanzin (scène 3D au défilement). Sorti de l'accueil
// le 30/11/2026 : l'accueil ne charge plus les modèles 3D (6,6 Mo).
export const metadata: Metadata = {
    title: { absolute: 'Le roi Béhanzin, roi du Dahomey (1889-1894) | Retour Gagnant Bénin' },
    description:
        "Abomey, les Amazones du Dahomey, l'exil en Martinique puis en Algérie : l'histoire du roi Béhanzin, et le lien qui unit la diaspora à la terre du Bénin.",
    alternates: { canonical: '/patrimoine/behanzin' },
};

export default function BehanzinPage() {
    return <BehanzinHeritage titre="h1" />;
}
