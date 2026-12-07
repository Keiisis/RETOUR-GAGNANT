-- ══════════════════════════════════════════════════════════════
--  SÉJOURS ÉVÉNEMENTIELS : arrivées au logement (accueil, Kevin 04/12)
--
--  À appliquer APRÈS 20261204_sejours_rotations_tarifs.sql, avec l'accord
--  de Kevin, dans le SQL Editor Supabase. Idempotent : on peut le relancer.
--
--  L'agent scanne le justificatif à l'accueil du logement et valide
--  l'arrivée : jour (heure du Bénin), heure (created_at), agent, personnes
--  arrivées. Une seule arrivée par réservation : le premier scan gagne,
--  y compris entre deux agents simultanés.
--
--  Sécurité : comme les autres tables sejour_*, RLS active SANS policy et
--  droits retirés à anon et authenticated ; tout passe par les routes API
--  (service role) : /api/agent/sejours/arrivees.
-- ══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.sejour_arrivees (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    evenement_id    uuid NOT NULL REFERENCES public.sejour_evenements (id) ON DELETE CASCADE,
    reservation_id  uuid NOT NULL REFERENCES public.sejour_reservations (id) ON DELETE CASCADE,
    jour            date NOT NULL,                                  -- jour d'arrivée, heure du Bénin
    personnes       int NOT NULL CHECK (personnes >= 1),            -- personnes arrivées
    agent           text NOT NULL DEFAULT '',                       -- identifiant de l'agent qui a validé
    created_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT sejour_arrivees_reservation_unique UNIQUE (reservation_id)
);
CREATE INDEX IF NOT EXISTS sejour_arrivees_evenement_jour_idx
    ON public.sejour_arrivees (evenement_id, jour);

-- ── Verrou : aucune lecture ni écriture par les clés publiques ──
DO $$
DECLARE
    r record;
BEGIN
    EXECUTE 'ALTER TABLE public.sejour_arrivees ENABLE ROW LEVEL SECURITY';
    FOR r IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sejour_arrivees' LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.sejour_arrivees', r.policyname);
    END LOOP;
    EXECUTE 'REVOKE ALL ON TABLE public.sejour_arrivees FROM anon, authenticated';
END $$;

-- ── Contrôle : RLS active, 0 policy, 0 droit public ──────────
SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_active,
       (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policies,
       has_table_privilege('anon', c.oid, 'SELECT') AS anon_peut_lire,
       has_table_privilege('authenticated', c.oid, 'SELECT') AS authenticated_peut_lire
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname = 'sejour_arrivees';
