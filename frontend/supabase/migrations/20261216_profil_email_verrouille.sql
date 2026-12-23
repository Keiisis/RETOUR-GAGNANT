-- ════════════════════════════════════════════════════════════════════════════
--  Profil client : un client ne peut plus réécrire l'e-mail de son profil.
--  NON APPLIQUÉ : à exécuter à la main (SQL Editor Supabase), après accord.
--
--  Constat (16/12/2026) : la règle client_profiles_proprietaire
--  (20260926_verrou_donnees_personnelles.sql) ouvre au client TOUTES les
--  colonnes de son profil, e-mail compris. Des routes prenaient
--  client_profiles.email pour l'adresse du client : en y inscrivant celle d'un
--  autre, un client recevait ses factures, billets, documents, dossiers.
--  Le code ne lit plus cet e-mail pour rattacher des données (il prend celui
--  du compte d'authentification). Ce fichier est la seconde barrière, et il
--  protège aussi les traitements qui cherchent encore un compte PAR l'e-mail
--  du profil (facture d'une commande, paraphe du payeur, notification d'une
--  réponse de rendez-vous, envoi d'une proposition dans l'app).
--
--  Règle (déclencheur BEFORE INSERT OR UPDATE OF email) :
--    · requête d'un utilisateur connecté (jeton « authenticated » ou « anon ») :
--      l'e-mail écrit doit être celui de SA session (auth.jwt() ->> 'email') ;
--      une mise à jour qui ne change pas l'e-mail passe toujours ;
--    · clé service (routes serveur), SQL Editor, Supabase Auth : inchangés.
--
--  Parcours légitimes relevés dans le code le 16/12/2026 :
--    · inscription du site (/api/client/register) : clé service ;
--    · profil du site (PATCH /api/client/profile) : clé service, e-mail exclu,
--      champ e-mail non modifiable à l'écran ;
--    · app mobile : updateProfile n'envoie plus l'e-mail ; la ligne manquante
--      est créée avec l'e-mail de la session (accepté) ; avatar et jeton push
--      n'écrivent pas l'e-mail ;
--    · dossiers mobiles, suppression de compte, effacement RGPD : clé service.
--  Aucune écriture d'e-mail de profil par un compte de l'équipe depuis le
--  navigateur n'a été trouvée : elle serait refusée elle aussi (passer par
--  une route serveur).
--
--  Exécution : SQL Editor Supabase, en une fois. Idempotent (rejouable).
-- ════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.rgb_profil_email_verrouille()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    role_jeton  text := coalesce(auth.jwt() ->> 'role', '');
    email_jeton text := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
BEGIN
    -- Hors requête d'un utilisateur (clé service, SQL Editor, Supabase Auth) : rien à contrôler.
    IF role_jeton NOT IN ('authenticated', 'anon') THEN
        RETURN NEW;
    END IF;

    -- E-mail inchangé : la mise à jour (nom, avatar, jeton push…) passe.
    IF TG_OP = 'UPDATE' AND NEW.email IS NOT DISTINCT FROM OLD.email THEN
        RETURN NEW;
    END IF;

    -- Seul l'e-mail de la session est accepté (création de la ligne, réalignement).
    IF lower(btrim(coalesce(NEW.email, ''))) = email_jeton THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'L''e-mail du profil suit celui du compte : il ne se modifie pas ici.'
        USING ERRCODE = '42501';
END $$;

DO $$
BEGIN
    IF to_regclass('public.client_profiles') IS NULL THEN
        RAISE NOTICE 'Table client_profiles absente : rien à faire.';
        RETURN;
    END IF;
    DROP TRIGGER IF EXISTS trg_client_profiles_email_verrouille ON public.client_profiles;
    CREATE TRIGGER trg_client_profiles_email_verrouille
        BEFORE INSERT OR UPDATE OF email ON public.client_profiles
        FOR EACH ROW EXECUTE FUNCTION public.rgb_profil_email_verrouille();
END $$;

-- ── Contrôle 1 : le déclencheur est en place et actif (une ligne, tgenabled = 'O').
SELECT tgname, tgenabled
FROM pg_trigger
WHERE tgrelid = 'public.client_profiles'::regclass
  AND tgname = 'trg_client_profiles_email_verrouille';

-- ── Contrôle 2 : profils dont l'e-mail diffère de celui du compte.
--    Attendu : aucune ligne. Chaque ligne est un profil à examiner AVANT tout
--    réalignement : rattachement détourné possible (e-mail d'un autre client),
--    ou e-mail de compte changé sans mise à jour du profil.
SELECT cp.id,
       cp.email  AS email_profil,
       u.email   AS email_compte,
       cp.updated_at
FROM public.client_profiles cp
JOIN auth.users u ON u.id = cp.id
WHERE lower(btrim(coalesce(cp.email, ''))) IS DISTINCT FROM lower(btrim(coalesce(u.email, '')))
ORDER BY cp.updated_at DESC NULLS LAST;

-- Réalignement, seulement après examen des lignes ci-dessus (ne pas exécuter à l'aveugle) :
-- UPDATE public.client_profiles cp
--    SET email = lower(btrim(u.email))
--   FROM auth.users u
--  WHERE u.id = cp.id
--    AND lower(btrim(coalesce(cp.email, ''))) IS DISTINCT FROM lower(btrim(coalesce(u.email, '')));
