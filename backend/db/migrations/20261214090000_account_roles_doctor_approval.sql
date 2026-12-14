-- ==============================================================================
-- ChronicAI — Account Role Separation + Doctor Approval Workflow
-- Migration: 20261214090000_account_roles_doctor_approval.sql
-- ==============================================================================
-- Goals
--   1. A patient account and a doctor account are DIFFERENT account types.
--      One auth user (one email) can only ever be one type.
--   2. A patient account may NOT create a doctor profile.
--   3. Doctors are created through registration, then an admin (separate portal)
--      approves / rejects / re-pends them. The guard trigger keeps users from
--      self-verifying.
--   4. Doctor profiles gain a 'rejected' status + review audit columns.
--
-- Safe to run on the existing database (idempotent, additive).
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. ACCOUNT TYPES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.accounts (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    account_type TEXT NOT NULL DEFAULT 'patient'
        CHECK (account_type IN ('patient', 'doctor')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Backfill every existing auth user exactly once. Anyone who already owns a
-- doctor_profiles row is a doctor, everyone else is a patient.
INSERT INTO public.accounts (user_id, account_type)
SELECT u.id,
       CASE WHEN dp.user_id IS NOT NULL THEN 'doctor' ELSE 'patient' END
FROM auth.users u
LEFT JOIN public.doctor_profiles dp ON dp.user_id = u.id
ON CONFLICT (user_id) DO NOTHING;

-- Row Level Security: a user may read only their own account row.
-- There is intentionally NO insert/update/delete policy for API roles, so the
-- account type can only change through the service role / SQL.
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS accounts_select_own ON public.accounts;
CREATE POLICY accounts_select_own ON public.accounts
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON public.accounts FROM anon;
GRANT SELECT ON public.accounts TO authenticated;
GRANT ALL ON public.accounts TO service_role;

-- ------------------------------------------------------------------------------
-- 2. DOCTOR PROFILE REVIEW COLUMNS + 'rejected' STATUS
-- ------------------------------------------------------------------------------
ALTER TABLE public.doctor_profiles
    ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE public.doctor_profiles
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE public.doctor_profiles
    ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

-- Widen the status check to include 'rejected'. The inline CHECK from the
-- original migration is auto-named <table>_<column>_check.
ALTER TABLE public.doctor_profiles
    DROP CONSTRAINT IF EXISTS doctor_profiles_verification_status_check;
ALTER TABLE public.doctor_profiles
    ADD CONSTRAINT doctor_profiles_verification_status_check
    CHECK (verification_status IN ('pending', 'verified', 'rejected', 'suspended'));

-- ------------------------------------------------------------------------------
-- 3. SIGNUP TRIGGER — respect the requested account type
-- ------------------------------------------------------------------------------
-- The signup form passes account_type in user metadata. Patients get a
-- health_profiles row; doctors do NOT (they register a doctor profile later).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_account_type TEXT;
    v_full_name    TEXT;
BEGIN
    v_account_type := lower(COALESCE(NULLIF(NEW.raw_user_meta_data->>'account_type', ''), 'patient'));
    IF v_account_type NOT IN ('patient', 'doctor') THEN
        v_account_type := 'patient';
    END IF;

    INSERT INTO public.accounts (user_id, account_type)
    VALUES (NEW.id, v_account_type)
    ON CONFLICT (user_id) DO UPDATE
        SET account_type = EXCLUDED.account_type,
            updated_at   = NOW();

    IF v_account_type = 'patient' THEN
        v_full_name := COALESCE(
            NEW.raw_user_meta_data->>'full_name',
            split_part(NEW.email, '@', 1),
            'Patient User'
        );

        INSERT INTO public.health_profiles (user_id, full_name, created_at, updated_at)
        VALUES (NEW.id, v_full_name, NOW(), NOW())
        ON CONFLICT (user_id) DO UPDATE
            SET full_name  = EXCLUDED.full_name,
                updated_at = NOW();
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- ------------------------------------------------------------------------------
-- 4. GUARD: only doctor accounts may own a doctor_profiles row
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_doctor_profile()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_account_type TEXT;
BEGIN
    -- Account-type gate applies to everyone, including the service role used by
    -- the registration API. It is impossible to turn a patient into a doctor.
    SELECT account_type INTO v_account_type
    FROM public.accounts
    WHERE user_id = NEW.user_id;

    IF TG_OP = 'INSERT' AND COALESCE(v_account_type, 'patient') <> 'doctor' THEN
        RAISE EXCEPTION 'doctor_account_required'
            USING ERRCODE = '42501',
                  HINT = 'Patient accounts cannot register as doctors. Create a separate doctor account.';
    END IF;

    -- Untrusted API roles may never self-verify / re-activate / re-review.
    IF current_user IN ('authenticated', 'anon') THEN
        IF TG_OP = 'INSERT' THEN
            NEW.verification_status := 'pending';
            NEW.verified_at         := NULL;
            NEW.is_active           := true;
            NEW.rejection_reason    := NULL;
            NEW.reviewed_at         := NULL;
            NEW.reviewed_by         := NULL;
        ELSE
            NEW.verification_status := OLD.verification_status;
            NEW.verified_at         := OLD.verified_at;
            NEW.is_active           := OLD.is_active;
            NEW.user_id             := OLD.user_id;
            NEW.rejection_reason    := OLD.rejection_reason;
            NEW.reviewed_at         := OLD.reviewed_at;
            NEW.reviewed_by         := OLD.reviewed_by;

            IF NEW.bmdc_number IS DISTINCT FROM OLD.bmdc_number THEN
                NEW.verification_status := 'pending';
                NEW.verified_at         := NULL;
                NEW.rejection_reason    := NULL;
                NEW.reviewed_at         := NULL;
                NEW.reviewed_by         := NULL;
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. GUARD: doctor accounts may NOT own a patient health_profile
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_health_profile_account()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_account_type TEXT;
BEGIN
    SELECT account_type INTO v_account_type
    FROM public.accounts
    WHERE user_id = NEW.user_id;

    IF COALESCE(v_account_type, 'patient') = 'doctor' THEN
        RAISE EXCEPTION 'patient_account_required'
            USING ERRCODE = '42501',
                  HINT = 'Doctor accounts do not own a patient health profile.';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_health_profile_account ON public.health_profiles;
CREATE TRIGGER trg_guard_health_profile_account
    BEFORE INSERT ON public.health_profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_health_profile_account();

COMMIT;

-- ==============================================================================
-- Verify after running:
--   SELECT account_type, count(*) FROM public.accounts GROUP BY account_type;
--   SELECT verification_status, count(*) FROM public.doctor_profiles GROUP BY 1;
-- ==============================================================================
