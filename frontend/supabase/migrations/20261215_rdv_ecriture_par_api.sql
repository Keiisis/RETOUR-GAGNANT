-- ════════════════════════════════════════════════════════════════════════════
--  Rendez-vous : écriture par l'API seulement (audit app mobile du 15/12/2026,
--  points I6 et I8). NON APPLIQUÉ : à exécuter à la main, après accord.
--
--  Constat : dans 20260926_verrou_donnees_personnelles.sql, deux règles
--  laissaient le client écrire lui-même dans rdv_requests :
--    · rdv_requests_client_maj (UPDATE) : TOUTES les colonnes de ses RDV
--      (date, heure, statut « confirme », motif…), sans passer par le serveur ;
--    · rdv_requests_client_creation (INSERT) : un RDV sans contrôle du créneau.
--
--  Préalable, fait dans le code (doit être EN LIGNE avant ce fichier) :
--    · app mobile : annulation par PATCH /api/rdv/[id] (AppointmentsScreen) ;
--    · site, espace client : demande par POST /api/rendez-vous
--      (app/client/rendez-vous/page.tsx).
--  Plus aucun INSERT ni UPDATE de rdv_requests ne part du navigateur ou du
--  téléphone d'un client. Les routes serveur (clé service) ne sont pas
--  concernées par RLS.
--
--  Ce qui reste après ce fichier :
--    · client : LECTURE de ses rendez-vous (rdv_requests_client_lecture) ;
--    · équipe : tout (rdv_requests_equipe) ;
--    · anonyme : rien.
--
--  ATTENTION, apps déjà installées : la version publiée annule encore par
--  UPDATE direct. Après ce fichier, son bouton « Annuler » répondra « L'annulation
--  a échoué » jusqu'à la mise à jour de l'app. Exécuter ce fichier quand la
--  build qui appelle /api/rdv/[id] est publiée (ou accepter ce délai).
--
--  Exécution : SQL Editor Supabase, en une fois. Idempotent (rejouable).
-- ════════════════════════════════════════════════════════════════════════════

DO $$
BEGIN
    IF to_regclass('public.rdv_requests') IS NULL THEN
        RAISE NOTICE 'Table rdv_requests absente : rien à faire.';
        RETURN;
    END IF;

    -- Plus de modification directe par le client (annulation : PATCH /api/rdv/[id]).
    DROP POLICY IF EXISTS rdv_requests_client_maj ON public.rdv_requests;

    -- Plus de création directe par le client (demande : POST /api/rendez-vous).
    DROP POLICY IF EXISTS rdv_requests_client_creation ON public.rdv_requests;
END $$;

-- Contrôle : seules doivent rester rdv_requests_client_lecture (SELECT)
-- et rdv_requests_equipe (ALL). Toute autre ligne INSERT/UPDATE ouverte aux
-- clients est à signaler avant de conclure.
SELECT policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'rdv_requests'
ORDER BY policyname;
