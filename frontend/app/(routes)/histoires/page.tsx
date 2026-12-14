import { T } from '@/lib/translation'
import { pageMeta } from '@/lib/seo'
import BehanzinApercu from '@/components/home/BehanzinApercu'

export const metadata = pageMeta(
    'Histoires | Retour Gagnant Bénin',
    "Béhanzin, roi du Dahomey, exilé en Martinique puis en Algérie : son histoire en récit narré de 8 min 34.",
    '/histoires',
    '/histoires/behanzin/assets/img/og-fauteuil.jpg',
)

// Une seule histoire publiée (Béhanzin) : aucune carte « à venir ».
export default function HistoiresPage() {
    return (
        <div className="bg-white">
            <h1 className="mx-auto max-w-[1200px] px-5 pt-8 font-fraunces text-5xl font-semibold leading-[1.05] tracking-[-0.02em] text-[#0d1a12] md:px-8 md:pt-12 md:text-6xl">
                <T>Histoires</T>
            </h1>
            <BehanzinApercu />
        </div>
    )
}
