-- ════════════════════════════════════════════════════════════════════════
--  RGB — régler une facture émise dans un mois clos (22/12/2026). NON APPLIQUÉE.
--
--  Le déclencheur `check_lock_documents_financiers` (20260416, fonction revue
--  le 13/08/2026) refuse toute mise à jour d'une facture dont le mois
--  d'émission est clos. Un client qui la paie en ligne est débité,
--  l'encaissement est inscrit dans paiements_manuels, puis la facture reste
--  impayée. La migration 20260615 prévoyait l'inverse (« une facture de mois
--  clos peut passer payé le mois suivant »), mais l'ancien déclencheur est
--  resté en place.
--
--  Ici, une seule exception au verrou, et tout le reste demeure refusé :
--    · table documents_financiers, mise à jour d'une FACTURE ;
--    · status passe à « paye » (il ne l'était pas) ;
--    · seuls changent status, paid_at, payment_provider, payment_method,
--      payment_transaction_id (et updated_at) : montants, lignes, client,
--      numéro et date d'émission restent identiques ;
--    · paid_at est renseigné et tombe dans un mois OUVERT : le règlement
--      n'entre jamais dans un mois déjà clos.
--  Un devis payé change de type et de numéro : il reste refusé.
--
--  Et un trou fermé : la fonction ne regardait que la NOUVELLE date. Changer
--  created_at, date_paiement ou date_depense vers un mois ouvert sortait la
--  ligne du mois clos, montant modifié compris. Les dates d'avant et d'après
--  sont contrôlées, comme le font déjà les routes du site (isPeriodLocked).
--
--  Idempotente. Retour arrière : relancer 20260813_fix_verrou_periode_reopened.sql.
--  Tant qu'elle n'est pas passée, le site trace ces paiements « à régulariser »
--  (lib/document-payment, soldeRefuse).
-- ════════════════════════════════════════════════════════════════════════

-- Contrôle préalable (lecture seule) : factures impayées d'un mois clos.
-- SELECT d.id, d.numero, d.status, d.total, d.currency, d.created_at
--   FROM public.documents_financiers d
--   JOIN public.clotures_mensuelles c
--     ON c.periode = TO_CHAR(d.created_at::DATE, 'YYYY-MM') AND COALESCE(c.status, 'closed') = 'closed'
--  WHERE d.type = 'facture' AND d.status <> 'paye';

CREATE OR REPLACE FUNCTION check_period_not_locked() RETURNS trigger AS $$
DECLARE
    dates            DATE[];
    periode_close    TEXT;
    champs_reglement CONSTANT TEXT[] := ARRAY['status', 'paid_at', 'payment_provider', 'payment_method', 'payment_transaction_id', 'updated_at'];
BEGIN
    -- Dates de rattachement comptable, avant et après (NULL à l'ajout ou à la suppression)
    IF TG_TABLE_NAME = 'paiements_manuels' THEN
        dates := ARRAY[OLD.date_paiement::DATE, NEW.date_paiement::DATE];
    ELSIF TG_TABLE_NAME = 'depenses' THEN
        dates := ARRAY[OLD.date_depense::DATE, NEW.date_depense::DATE];
    ELSIF TG_TABLE_NAME = 'documents_financiers' THEN
        dates := ARRAY[OLD.created_at::DATE, NEW.created_at::DATE];
    ELSE
        RETURN COALESCE(NEW, OLD);
    END IF;

    -- Seules les clôtures 'closed' verrouillent (un mois rouvert redevient écrivable).
    -- Sans date, aucun mois ne correspond : on laisse passer.
    SELECT MIN(periode) INTO periode_close
    FROM clotures_mensuelles
    WHERE periode IN (TO_CHAR(dates[1], 'YYYY-MM'), TO_CHAR(dates[2], 'YYYY-MM'))
      AND COALESCE(status, 'closed') = 'closed';

    IF periode_close IS NOT NULL THEN
        -- Seule exception : le règlement d'une facture, montants et lignes inchangés.
        IF TG_TABLE_NAME = 'documents_financiers' AND TG_OP = 'UPDATE' THEN
            IF NEW.type = 'facture'
               AND OLD.status IS DISTINCT FROM 'paye' AND NEW.status = 'paye'
               AND NEW.paid_at IS NOT NULL
               AND (to_jsonb(NEW) - champs_reglement) = (to_jsonb(OLD) - champs_reglement)
               AND NOT EXISTS (
                   SELECT 1 FROM clotures_mensuelles
                   WHERE periode = TO_CHAR(NEW.paid_at::DATE, 'YYYY-MM')
                     AND COALESCE(status, 'closed') = 'closed'
               )
            THEN
                RETURN NEW;
            END IF;
        END IF;
        RAISE EXCEPTION
            'Periode comptable % cloturee : ecriture refusee. Rouvrez la cloture avant de modifier.', periode_close
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

-- Essai sans effet, à lancer après la migration avec l'id d'une facture trouvée
-- par le contrôle ci-dessus : la première mise à jour passe, la seconde est refusée.
-- BEGIN;
-- UPDATE public.documents_financiers SET status = 'paye', paid_at = NOW(), payment_provider = 'kkiapay' WHERE id = '<id>';
-- UPDATE public.documents_financiers SET total = total + 1 WHERE id = '<id>';
-- ROLLBACK;
