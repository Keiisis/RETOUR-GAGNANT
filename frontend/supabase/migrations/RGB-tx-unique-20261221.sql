-- ══════════════════════════════════════════════════════════════
--  RGB-tx-unique-20261221 : une transaction de paiement, une commande
--
--  /api/checkout/verify et les webhooks refusent une transaction déjà
--  portée par une autre commande « completed », mais par une lecture
--  suivie d'une écriture : deux vérifications simultanées sur deux
--  commandes avec la même transaction passaient toutes les deux (revue
--  sécurité du 21/12/2026, N2). Cet index unique rend la règle atomique :
--  la seconde écriture échoue en base.
--
--  Partiel : seules les valeurs renseignées comptent (NULL et chaîne vide
--  restent permis, une commande en attente n'a souvent pas encore de
--  transaction).
--
--  Idempotent. À coller dans l'éditeur SQL Supabase (NON appliquée).
-- ══════════════════════════════════════════════════════════════

-- ── 1. CONTRÔLE AVANT CRÉATION ───────────────────────────────────
--  À lancer seul d'abord. Résultat vide = l'index peut être créé.
--  Sinon, chaque ligne est une transaction portée par plusieurs commandes :
--  à régler à la main (garder la commande réellement payée, effacer la
--  transaction des autres) avant de passer à l'étape 2.
--
-- SELECT transaction_id,
--        count(*)                                   AS nb_commandes,
--        array_agg(id ORDER BY created_at)             AS commandes,
--        array_agg(payment_status ORDER BY created_at) AS statuts
--   FROM public.orders
--  WHERE transaction_id IS NOT NULL
--    AND transaction_id <> ''
--  GROUP BY transaction_id
-- HAVING count(*) > 1
--  ORDER BY nb_commandes DESC;

-- ── 2. CRÉATION (refuse de s'appliquer s'il reste des doublons) ──
DO $$
DECLARE
    doublons integer;
BEGIN
    SELECT count(*) INTO doublons FROM (
        SELECT transaction_id
          FROM public.orders
         WHERE transaction_id IS NOT NULL AND transaction_id <> ''
         GROUP BY transaction_id
        HAVING count(*) > 1
    ) d;

    IF doublons > 0 THEN
        RAISE EXCEPTION 'orders.transaction_id : % transaction(s) en double. Lancez la requête de contrôle (étape 1) et réglez-les avant de créer l''index.', doublons;
    END IF;

    CREATE UNIQUE INDEX IF NOT EXISTS orders_transaction_id_unique
        ON public.orders (transaction_id)
        WHERE transaction_id IS NOT NULL AND transaction_id <> '';
END $$;

-- ── 3. CONTRÔLE APRÈS ────────────────────────────────────────────
SELECT indexname, indexdef
  FROM pg_indexes
 WHERE schemaname = 'public'
   AND tablename = 'orders'
   AND indexname = 'orders_transaction_id_unique';
