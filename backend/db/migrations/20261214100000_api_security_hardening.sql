-- ==============================================================================
-- ChronicAI - API Security Hardening
-- Migration: 20261214100000_api_security_hardening.sql
-- ==============================================================================
--   1. Guideline text grounds the answers every patient sees, so only the service
--      role may write it. It was previously writable by anon through a SECURITY
--      DEFINER function.
--   2. Guidelines are readable by signed-in users only.
--   3. log_audit_event can no longer be called without signing in.
--   4. Embeddings may only be attached to a document the caller owns.
--
-- Idempotent. Changes permissions only: no data is modified or deleted.
-- ==============================================================================

BEGIN;

-- 1. Guideline writes
REVOKE ALL ON FUNCTION public.ingest_medical_knowledge_chunk(text, text, int, text, vector, jsonb, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_medical_knowledge_chunk(text, text, int, text, vector, jsonb, text)
    TO service_role;

REVOKE ALL ON public.medical_knowledge_embeddings FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.medical_knowledge_embeddings FROM authenticated;

-- 2. Guideline reads ("Authenticated users can query medical knowledge" stays in place)
DROP POLICY IF EXISTS "Public read on medical knowledge" ON public.medical_knowledge_embeddings;

-- 3. Audit log
REVOKE ALL ON FUNCTION public.log_audit_event(text, text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_audit_event(text, text, uuid, jsonb) TO authenticated, service_role;

-- 4. Embeddings must belong to the caller AND to one of the caller's documents
DROP POLICY IF EXISTS "Users can insert own document embeddings" ON public.document_embeddings;
CREATE POLICY "Users can insert own document embeddings" ON public.document_embeddings
    FOR INSERT TO authenticated
    WITH CHECK (
        (SELECT auth.uid()) = user_id
        AND EXISTS (
            SELECT 1 FROM public.medical_documents d
            WHERE d.id = document_id AND d.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS "Users can update own document embeddings" ON public.document_embeddings;
CREATE POLICY "Users can update own document embeddings" ON public.document_embeddings
    FOR UPDATE TO authenticated
    USING ((SELECT auth.uid()) = user_id)
    WITH CHECK (
        (SELECT auth.uid()) = user_id
        AND EXISTS (
            SELECT 1 FROM public.medical_documents d
            WHERE d.id = document_id AND d.user_id = (SELECT auth.uid())
        )
    );

COMMIT;
