// Blog : articles publiés lus CÔTÉ SERVEUR (03/12/2026), donc présents dans le
// HTML ; avant, la page montrait un indicateur de chargement au premier affichage.
import BlogListe, { type BlogPost } from './BlogListe'
import { lireLignes } from '@/lib/contenu-page'

export const revalidate = 60

export default async function BlogPage() {
    const posts = await lireLignes<BlogPost>('blog_posts', 'id, title, slug, excerpt, cover_image, category, author, views, created_at, tags', {
        egal: ['is_published', true],
        tri: ['created_at', false],
    })
    return <BlogListe posts={posts} />
}
