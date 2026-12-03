-- ══════════════════════════════════════════════════════════════
--  SÉJOURS ÉVÉNEMENTIELS (Vodun Days 2027, Ouidah, et suivants)
--
--  RGB loue en bloc des appartements à la SImAU, les meuble et les
--  reloue à la nuit. Elle vend aussi des passes navette (logés ou non),
--  des transferts aéroport et des packs.
--
--  Phase 1 : pré-réservation sans paiement (mesure de la demande).
--  Phase 2 : réservation payante par le checkout (order_id prêt).
--
--  Tout est saisi dans les panneaux Admin et Agent : aucune ligne de
--  données ici, aucun prix, site, capacité ni horaire.
--
--  Sécurité : RLS activée SANS aucune policy pour anon et authenticated,
--  droits de table retirés. Lecture publique et écritures passent par
--  les routes API (service role) qui filtrent les colonnes : les coûts
--  internes (cout_bloc, cout_ameublement, cout_jour, transporteur) et
--  les réservations ne sortent jamais par la clé publique.
--
--  Idempotent. À appliquer dans le SQL Editor Supabase avec l'accord
--  de Kevin.
-- ══════════════════════════════════════════════════════════════

-- ── Événement ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.sejour_evenements (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug                  text NOT NULL UNIQUE,
    titre                 text NOT NULL DEFAULT '',
    description           text NOT NULL DEFAULT '',
    lieu                  text NOT NULL DEFAULT '',
    date_debut            date NOT NULL,                     -- première arrivée possible
    date_fin              date NOT NULL,                     -- dernier départ possible
    devise                text NOT NULL DEFAULT 'XOF',       -- une devise par événement : totaux homogènes
    publie                boolean NOT NULL DEFAULT false,    -- offre visible sur le site
    preresa_active        boolean NOT NULL DEFAULT false,    -- phase 1
    paiement_actif        boolean NOT NULL DEFAULT false,    -- phase 2
    nuits_a_la_carte      boolean NOT NULL DEFAULT false,
    conditions_annulation text NOT NULL DEFAULT '',
    telephone_permanence  text NOT NULL DEFAULT '',
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT sejour_evenements_dates_chk CHECK (date_fin > date_debut),
    CONSTRAINT sejour_evenements_slug_chk CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

-- ── Logements : un bloc loué par site et par type ────────────
CREATE TABLE IF NOT EXISTS public.sejour_logements (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    evenement_id        uuid NOT NULL REFERENCES public.sejour_evenements (id) ON DELETE CASCADE,
    site                text NOT NULL DEFAULT '',
    type                text NOT NULL DEFAULT '',
    description         text NOT NULL DEFAULT '',
    capacite_personnes  int NOT NULL DEFAULT 0 CHECK (capacite_personnes >= 0),   -- par unité
    nombre_unites       int NOT NULL DEFAULT 0 CHECK (nombre_unites >= 0),
    prix_nuit           numeric NOT NULL DEFAULT 0 CHECK (prix_nuit >= 0),        -- par nuit et par unité
    equipements         text[] NOT NULL DEFAULT '{}',
    photos              text[] NOT NULL DEFAULT '{}',
    temps_trajet        text NOT NULL DEFAULT '',
    chambres            int CHECK (chambres IS NULL OR chambres >= 0),            -- fiche affichée au client
    salles_de_bain      int CHECK (salles_de_bain IS NULL OR salles_de_bain >= 0),
    surface_m2          int CHECK (surface_m2 IS NULL OR surface_m2 >= 0),
    cout_bloc           numeric NOT NULL DEFAULT 0 CHECK (cout_bloc >= 0),        -- INTERNE : loyer du bloc, période entière
    cout_ameublement    numeric NOT NULL DEFAULT 0 CHECK (cout_ameublement >= 0), -- INTERNE
    actif               boolean NOT NULL DEFAULT false,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sejour_logements_evenement_idx ON public.sejour_logements (evenement_id);

-- ── Forfaits de séjour ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.sejour_forfaits (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    evenement_id  uuid NOT NULL REFERENCES public.sejour_evenements (id) ON DELETE CASCADE,
    libelle       text NOT NULL DEFAULT '',
    date_arrivee  date NOT NULL,
    date_depart   date NOT NULL,
    actif         boolean NOT NULL DEFAULT false,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT sejour_forfaits_dates_chk CHECK (date_depart > date_arrivee)
);
CREATE INDEX IF NOT EXISTS sejour_forfaits_evenement_idx ON public.sejour_forfaits (evenement_id);

-- ── Options : navette jour / séjour, transfert, pack ─────────
CREATE TABLE IF NOT EXISTS public.sejour_options (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    evenement_id   uuid NOT NULL REFERENCES public.sejour_evenements (id) ON DELETE CASCADE,
    type           text NOT NULL CHECK (type IN ('navette_jour', 'navette_sejour', 'transfert_aeroport', 'pack')),
    libelle        text NOT NULL DEFAULT '',
    description    text NOT NULL DEFAULT '',
    prix           numeric NOT NULL DEFAULT 0 CHECK (prix >= 0),
    par_personne   boolean NOT NULL DEFAULT true,           -- sinon prix par réservation
    capacite       int CHECK (capacite IS NULL OR capacite >= 0), -- quantité max vendable, NULL = sans limite
    inclut_navette boolean NOT NULL DEFAULT false,          -- pack : compte dans les places de navette
    actif          boolean NOT NULL DEFAULT false,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sejour_options_evenement_idx ON public.sejour_options (evenement_id);

-- ── Navettes : un circuit par ligne ──────────────────────────
CREATE TABLE IF NOT EXISTS public.sejour_navettes (
    id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    evenement_id            uuid NOT NULL REFERENCES public.sejour_evenements (id) ON DELETE CASCADE,
    circuit                 text NOT NULL DEFAULT '',
    transporteur            text NOT NULL DEFAULT '',          -- INTERNE
    points_prise_en_charge  text[] NOT NULL DEFAULT '{}',
    horaires                jsonb NOT NULL DEFAULT '[]'::jsonb, -- tableau de lignes de texte
    jours                   date[] NOT NULL DEFAULT '{}',       -- vide = tous les jours de l'événement
    capacite_places         int NOT NULL DEFAULT 0 CHECK (capacite_places >= 0), -- places par jour
    cout_jour               numeric NOT NULL DEFAULT 0 CHECK (cout_jour >= 0),   -- INTERNE : véhicule + chauffeur
    actif                   boolean NOT NULL DEFAULT false,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sejour_navettes_evenement_idx ON public.sejour_navettes (evenement_id);

-- ── Véhicules (bus) d'un circuit : leurs places font la capacité du jour ──
-- Sans véhicule saisi pour un circuit, sa colonne capacite_places s'applique.
CREATE TABLE IF NOT EXISTS public.sejour_vehicules (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    evenement_id     uuid NOT NULL REFERENCES public.sejour_evenements (id) ON DELETE CASCADE,
    navette_id       uuid NOT NULL REFERENCES public.sejour_navettes (id) ON DELETE CASCADE,
    nom              text NOT NULL DEFAULT '',
    immatriculation  text NOT NULL DEFAULT '',          -- INTERNE
    places           int NOT NULL DEFAULT 0 CHECK (places >= 0),
    jours            date[] NOT NULL DEFAULT '{}',       -- vide = tous les jours du circuit
    actif            boolean NOT NULL DEFAULT true,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sejour_vehicules_navette_idx ON public.sejour_vehicules (navette_id);

-- ── Réservations ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.sejour_reservations (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    evenement_id      uuid NOT NULL REFERENCES public.sejour_evenements (id) ON DELETE RESTRICT,
    code_qr           text NOT NULL UNIQUE,                 -- contenu du futur justificatif QR (phase 2)
    statut            text NOT NULL DEFAULT 'pre_reservation'
                      CHECK (statut IN ('pre_reservation', 'attente_paiement', 'payee', 'a_rembourser', 'annulee')),
    nom               text NOT NULL DEFAULT '',
    prenom            text NOT NULL DEFAULT '',
    email             text NOT NULL DEFAULT '',
    telephone         text NOT NULL DEFAULT '',
    pays              text NOT NULL DEFAULT '',
    personnes         int NOT NULL CHECK (personnes >= 1),
    logement_id       uuid REFERENCES public.sejour_logements (id) ON DELETE RESTRICT,
    unites            int NOT NULL DEFAULT 0 CHECK (unites >= 0),
    forfait_id        uuid REFERENCES public.sejour_forfaits (id) ON DELETE SET NULL,
    date_arrivee      date,                                 -- figées : le forfait peut changer ensuite
    date_depart       date,
    nuits             int NOT NULL DEFAULT 0 CHECK (nuits >= 0),
    prix_nuit         numeric NOT NULL DEFAULT 0,           -- figé à la demande
    montant_logement  numeric NOT NULL DEFAULT 0,
    options           jsonb NOT NULL DEFAULT '[]'::jsonb,   -- lignes avec prix unitaires figés
    montant_total     numeric NOT NULL DEFAULT 0 CHECK (montant_total >= 0), -- recalculé côté serveur
    devise            text NOT NULL DEFAULT 'XOF',
    order_id          uuid UNIQUE REFERENCES public.orders (id) ON DELETE SET NULL, -- phase 2
    unite_attribuee   text NOT NULL DEFAULT '',
    notes             text NOT NULL DEFAULT '',             -- notes internes de l'équipe
    message_client    text NOT NULL DEFAULT '',
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT sejour_reservations_dates_chk CHECK (
        (logement_id IS NULL AND date_arrivee IS NULL AND date_depart IS NULL)
        OR (logement_id IS NOT NULL AND date_depart > date_arrivee AND unites >= 1)
    )
);
CREATE INDEX IF NOT EXISTS sejour_reservations_evenement_statut_idx
    ON public.sejour_reservations (evenement_id, statut, created_at DESC);
CREATE INDEX IF NOT EXISTS sejour_reservations_logement_idx ON public.sejour_reservations (logement_id);

-- ── Verrou de réservation (bail) : une ligne par événement ──
-- Prise par UPDATE conditionnel (detenu_jusqu < maintenant) dans
-- lib/sejours-verrou.ts : deux réservations simultanées ne peuvent plus
-- dépasser une capacité (contrôle + insertion faits sous ce verrou).
CREATE TABLE IF NOT EXISTS public.sejour_verrous (
    evenement_id uuid PRIMARY KEY REFERENCES public.sejour_evenements(id) ON DELETE CASCADE,
    detenu_jusqu timestamptz NOT NULL DEFAULT '1970-01-01T00:00:00Z',
    jeton        uuid
);

-- ── Verrou : aucune lecture ni écriture par les clés publiques ──
DO $$
DECLARE
    t text;
    r record;
BEGIN
    FOREACH t IN ARRAY ARRAY['sejour_evenements', 'sejour_logements', 'sejour_forfaits',
                             'sejour_options', 'sejour_navettes', 'sejour_vehicules', 'sejour_reservations', 'sejour_verrous'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        FOR r IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t LOOP
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, t);
        END LOOP;
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated', t);
    END LOOP;
END $$;

-- ── Contrôle : RLS active partout, 0 policy, 0 droit public ──
SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_active,
       (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policies,
       has_table_privilege('anon', c.oid, 'SELECT') AS anon_peut_lire
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
  AND c.relname IN ('sejour_evenements', 'sejour_logements', 'sejour_forfaits',
                    'sejour_options', 'sejour_navettes', 'sejour_vehicules', 'sejour_reservations', 'sejour_verrous')
ORDER BY c.relname;
