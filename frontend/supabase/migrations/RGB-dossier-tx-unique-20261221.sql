-- ════════════════════════════════════════════════════════════════════════
--  RGB — un seul dossier de suivi par transaction (21/12/2026). NON APPLIQUÉE.
--
--  Le serveur ouvre le dossier Fa / Permis / Logement quand il solde la
--  commande (lib/commande-apres-paiement), une ancienne application peut
--  encore l'ouvrir par POST /api/mobile/dossiers. Les deux lisent avant
--  d'écrire : une course peut créer deux dossiers. Cet index la ferme ; le
--  code traite la violation (23505) comme « dossier déjà ouvert ».
--
--  Idempotente : réexécutable. Refuse de créer l'index s'il existe déjà des
--  doublons (rien n'est supprimé ni modifié : à régler à la main d'abord).
-- ════════════════════════════════════════════════════════════════════════

-- Contrôle préalable (lecture seule) : transactions portées par plusieurs dossiers.
-- SELECT btrim(transaction_id) AS transaction_id, count(*) AS dossiers,
--        array_agg(id ORDER BY created_at) AS ids,
--        array_agg(num_dossier ORDER BY created_at) AS numeros
--   FROM public.dossier_tracking
--  WHERE transaction_id IS NOT NULL AND btrim(transaction_id) <> ''
--  GROUP BY btrim(transaction_id)
-- HAVING count(*) > 1
--  ORDER BY dossiers DESC;

DO $$
DECLARE
    nb_doublons integer;
BEGIN
    SELECT count(*) INTO nb_doublons FROM (
        SELECT 1
          FROM public.dossier_tracking
         WHERE transaction_id IS NOT NULL AND btrim(transaction_id) <> ''
         GROUP BY btrim(transaction_id)
        HAVING count(*) > 1
    ) d;
    IF nb_doublons > 0 THEN
        RAISE EXCEPTION 'dossier_tracking : % transaction(s) portée(s) par plusieurs dossiers. Lancez la requête de contrôle en tête de ce fichier, régularisez, puis relancez.', nb_doublons;
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS dossier_tracking_transaction_unique
    ON public.dossier_tracking (transaction_id)
    WHERE transaction_id IS NOT NULL AND btrim(transaction_id) <> '';

COMMENT ON INDEX public.dossier_tracking_transaction_unique IS
    'Un dossier de suivi par transaction (RGB-dossier-tx-unique-20261221.sql) ; le code lit 23505 comme « déjà ouvert ».';
