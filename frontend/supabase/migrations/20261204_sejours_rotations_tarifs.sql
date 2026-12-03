-- ══════════════════════════════════════════════════════════════
--  SÉJOURS ÉVÉNEMENTIELS : départs de navette (rotations) et tarifs
--  flexibles des appartements (demande de Kevin du 03/12/2026).
--
--  À appliquer APRÈS 20261202_sejours_evenementiels.sql et
--  20261203_sejours_paiement.sql, avec l'accord de Kevin, dans le SQL
--  Editor Supabase. Idempotent : peut être rejouée sans effet.
--
--  1. sejour_departs : départs à heure fixe d'un circuit, aller ou
--     retour. Places = celles du bus affecté s'il roule ce jour-là, sinon
--     `places`, sinon 0 (calcul dans lib/sejours.ts). Un circuit sans
--     départ actif garde la capacité du jour (bus ou capacite_places).
--  2. sejour_options.tarif_navette : pass navette jour au prix « jour »
--     (aller et retour compris, comportement d'avant) ou « trajet ».
--  3. sejour_logements : prix d'un bloc de 7 nuits, de 30 nuits, séjour
--     minimum. Le site prend toujours le total le moins cher.
--  4. sejour_evenements : période de location des appartements, qui peut
--     déborder des dates de l'occasion (vide : dates de l'occasion).
--  5. sejour_montees : la montée se compte par départ ; l'unicité inclut
--     le départ (NULL pour un circuit sans départ).
--  6. Ajouts de Kevin (03/12) :
--     • location à la journée, sans nuit : sejour_logements.journee_possible,
--       prix_journee, heures_journee ; sejour_reservations.journees (dates
--       louées ; date_arrivee/date_depart les encadrent). Une journée D et la
--       nuit qui commence le soir de D occupent la même unité ;
--     • fiche des bus : sejour_vehicules.photos, equipements, description.
--
--  Aucune ligne de données : heures, places et prix se saisissent dans
--  les panneaux Admin et Agent.
--
--  Sécurité : comme les autres tables sejour_*, RLS active SANS policy et
--  droits retirés à anon et authenticated ; tout passe par les routes API
--  (service role).
-- ══════════════════════════════════════════════════════════════

-- ── 1. Départs de navette ────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.sejour_departs (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    evenement_id  uuid NOT NULL REFERENCES public.sejour_evenements (id) ON DELETE CASCADE,
    navette_id    uuid NOT NULL REFERENCES public.sejour_navettes (id) ON DELETE CASCADE,
    sens          text NOT NULL CHECK (sens IN ('aller', 'retour')),
    heure         text NOT NULL CHECK (heure ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),  -- HH:MM, heure du Bénin
    point_depart  text NOT NULL DEFAULT '',                -- vide : points du circuit
    jours         date[] NOT NULL DEFAULT '{}',            -- vide : tous les jours de service du circuit
    vehicule_id   uuid REFERENCES public.sejour_vehicules (id) ON DELETE SET NULL,
    places        int CHECK (places IS NULL OR places >= 0), -- sans bus, ou bus absent ce jour-là
    actif         boolean NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sejour_departs_navette_idx ON public.sejour_departs (navette_id, heure);
CREATE INDEX IF NOT EXISTS sejour_departs_evenement_idx ON public.sejour_departs (evenement_id);

-- ── 2. Tarif du pass navette jour ────────────────────────────
ALTER TABLE public.sejour_options
    ADD COLUMN IF NOT EXISTS tarif_navette text NOT NULL DEFAULT 'jour';
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sejour_options_tarif_navette_chk') THEN
        ALTER TABLE public.sejour_options
            ADD CONSTRAINT sejour_options_tarif_navette_chk CHECK (tarif_navette IN ('jour', 'trajet'));
    END IF;
END $$;

-- ── 3. Tarifs dégressifs et séjour minimum des logements ─────
ALTER TABLE public.sejour_logements
    ADD COLUMN IF NOT EXISTS prix_semaine numeric,   -- bloc de 7 nuits, par unité ; NULL = pas de tarif semaine
    ADD COLUMN IF NOT EXISTS prix_mois    numeric,   -- bloc de 30 nuits, par unité ; NULL = pas de tarif mois
    ADD COLUMN IF NOT EXISTS nuits_min    int;       -- NULL ou 0 = 1 nuit
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sejour_logements_tarifs_chk') THEN
        ALTER TABLE public.sejour_logements
            ADD CONSTRAINT sejour_logements_tarifs_chk CHECK (
                (prix_semaine IS NULL OR prix_semaine >= 0)
                AND (prix_mois IS NULL OR prix_mois >= 0)
                AND (nuits_min IS NULL OR nuits_min >= 0)
            );
    END IF;
END $$;

-- ── 4. Période de location des appartements ──────────────────
ALTER TABLE public.sejour_evenements
    ADD COLUMN IF NOT EXISTS location_debut date,    -- NULL = date_debut
    ADD COLUMN IF NOT EXISTS location_fin   date;    -- NULL = date_fin
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sejour_evenements_location_chk') THEN
        ALTER TABLE public.sejour_evenements
            ADD CONSTRAINT sejour_evenements_location_chk CHECK (
                location_debut IS NULL OR location_fin IS NULL OR location_fin > location_debut
            );
    END IF;
END $$;

-- ── 5. Montées : une par passager, par jour et par départ ────
ALTER TABLE public.sejour_montees
    ADD COLUMN IF NOT EXISTS depart_id uuid REFERENCES public.sejour_departs (id) ON DELETE RESTRICT;
ALTER TABLE public.sejour_montees DROP CONSTRAINT IF EXISTS sejour_montees_unique;
-- NULL (circuit sans départ) compte comme une valeur : un seul scan par jour sur ce circuit.
CREATE UNIQUE INDEX IF NOT EXISTS sejour_montees_unique_depart_idx ON public.sejour_montees (
    reservation_id, passager, navette_id, jour,
    COALESCE(depart_id, '00000000-0000-0000-0000-000000000000'::uuid)
);

-- ── 6. Ajouts de Kevin (03/12) ───────────────────────────────
-- Location à la journée, sans nuit.
ALTER TABLE public.sejour_logements
    ADD COLUMN IF NOT EXISTS journee_possible boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS prix_journee     numeric,                   -- par journée et par unité
    ADD COLUMN IF NOT EXISTS heures_journee   text NOT NULL DEFAULT '';  -- affiché tel quel, ex. « 10:00 – 18:00 »
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sejour_logements_journee_chk') THEN
        ALTER TABLE public.sejour_logements
            ADD CONSTRAINT sejour_logements_journee_chk CHECK (prix_journee IS NULL OR prix_journee >= 0);
    END IF;
END $$;
ALTER TABLE public.sejour_reservations
    ADD COLUMN IF NOT EXISTS journees date[] NOT NULL DEFAULT '{}';   -- vide : réservation à la nuit

-- Fiche des bus montrée au client.
ALTER TABLE public.sejour_vehicules
    ADD COLUMN IF NOT EXISTS photos      text[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS equipements text[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';

-- ── Verrou : aucune lecture ni écriture par les clés publiques ──
DO $$
DECLARE
    r record;
BEGIN
    EXECUTE 'ALTER TABLE public.sejour_departs ENABLE ROW LEVEL SECURITY';
    FOR r IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sejour_departs' LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.sejour_departs', r.policyname);
    END LOOP;
    EXECUTE 'REVOKE ALL ON TABLE public.sejour_departs FROM anon, authenticated';
END $$;

-- ── Contrôle : RLS active, 0 policy, 0 droit public ──────────
SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_active,
       (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policies,
       has_table_privilege('anon', c.oid, 'SELECT') AS anon_peut_lire
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname IN ('sejour_departs', 'sejour_montees')
ORDER BY c.relname;
