-- ══════════════════════════════════════════════════════════════
--  SÉJOURS ÉVÉNEMENTIELS : phase 2 (paiement, justificatif QR, montées)
--
--  À appliquer APRÈS 20261202_sejours_evenementiels.sql, avec l'accord
--  de Kevin, dans le SQL Editor Supabase. Idempotent.
--
--  1. Délai de paiement par événement, saisi dans les panneaux (0 = la
--     réservation payante reste fermée : aucune durée n'est codée).
--  2. Échéance de paiement par réservation : passé `expire_le`, une
--     réservation « attente_paiement » ne retient plus de place (calcul
--     dans lib/sejours.ts, aucune tâche planifiée).
--  3. Montées dans la navette : une ligne par personne, par jour et par
--     circuit (contrainte d'unicité : le premier scan gagne).
--
--  Sécurité : comme les autres tables sejour_*, RLS active SANS policy
--  et droits retirés à anon et authenticated ; tout passe par les routes
--  API (service role).
-- ══════════════════════════════════════════════════════════════

ALTER TABLE public.sejour_evenements
    ADD COLUMN IF NOT EXISTS delai_paiement_minutes int NOT NULL DEFAULT 0;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sejour_evenements_delai_chk') THEN
        ALTER TABLE public.sejour_evenements
            ADD CONSTRAINT sejour_evenements_delai_chk CHECK (delai_paiement_minutes >= 0);
    END IF;
END $$;

ALTER TABLE public.sejour_reservations
    ADD COLUMN IF NOT EXISTS expire_le timestamptz;   -- échéance du paiement (attente_paiement)

-- ── Montées dans la navette ──────────────────────────────────
CREATE TABLE IF NOT EXISTS public.sejour_montees (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    evenement_id    uuid NOT NULL REFERENCES public.sejour_evenements (id) ON DELETE CASCADE,
    reservation_id  uuid NOT NULL REFERENCES public.sejour_reservations (id) ON DELETE CASCADE,
    navette_id      uuid NOT NULL REFERENCES public.sejour_navettes (id) ON DELETE RESTRICT,
    jour            date NOT NULL,
    passager        int NOT NULL CHECK (passager >= 1),   -- rang de la personne dans la réservation
    agent           text NOT NULL DEFAULT '',             -- identifiant de l'agent qui a scanné
    created_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT sejour_montees_unique UNIQUE (reservation_id, passager, navette_id, jour)
);
CREATE INDEX IF NOT EXISTS sejour_montees_evenement_jour_idx
    ON public.sejour_montees (evenement_id, jour, navette_id);

-- ── Verrou : aucune lecture ni écriture par les clés publiques ──
DO $$
DECLARE
    r record;
BEGIN
    EXECUTE 'ALTER TABLE public.sejour_montees ENABLE ROW LEVEL SECURITY';
    FOR r IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sejour_montees' LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.sejour_montees', r.policyname);
    END LOOP;
    EXECUTE 'REVOKE ALL ON TABLE public.sejour_montees FROM anon, authenticated';
END $$;

-- ── Contrôle : RLS active, 0 policy, 0 droit public ──────────
SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_active,
       (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policies,
       has_table_privilege('anon', c.oid, 'SELECT') AS anon_peut_lire
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname = 'sejour_montees';
