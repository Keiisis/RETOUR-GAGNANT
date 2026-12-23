-- ══════════════════════════════════════════════════════════════
--  RGB-doc-key-20261221 : type de pièce d'un dossier (doc_key)
--
--  Les pièces déposées sur un dossier (dossier_documents, et la table
--  historique documents) ne gardaient que le nom du fichier et son type
--  MIME : impossible de savoir quelle pièce attendue elles fournissent.
--  `doc_key` reprend les clés du formulaire nationalité
--  (lib/nationality-docs.ts : identite, naissance_demandeur, …).
--
--  /api/mobile/dossiers fonctionne avant ET après cette migration : sans la
--  colonne, la clé est déduite du nom de fichier (« <clé>_… »).
--
--  Idempotent. À coller dans l'éditeur SQL Supabase (non appliquée).
-- ══════════════════════════════════════════════════════════════

ALTER TABLE public.dossier_documents ADD COLUMN IF NOT EXISTS doc_key text;
ALTER TABLE public.documents         ADD COLUMN IF NOT EXISTS doc_key text;

DO $$
BEGIN
    ALTER TABLE public.dossier_documents
        ADD CONSTRAINT dossier_documents_doc_key_format
        CHECK (doc_key IS NULL OR doc_key ~ '^[a-z0-9_]{1,40}$');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE public.documents
        ADD CONSTRAINT documents_doc_key_format
        CHECK (doc_key IS NULL OR doc_key ~ '^[a-z0-9_]{1,40}$');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Contrôle
SELECT table_name, column_name
  FROM information_schema.columns
 WHERE table_schema = 'public'
   AND table_name IN ('dossier_documents', 'documents')
   AND column_name = 'doc_key';
