-- Public Directory of Scraped Doctors from bddoctorsdirectory.com
BEGIN;

CREATE TABLE IF NOT EXISTS public.directory_doctors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_url TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    alternate_name TEXT,
    specialty TEXT NOT NULL,
    categories TEXT[] NOT NULL DEFAULT '{}',
    city TEXT,
    hospitals TEXT[] NOT NULL DEFAULT '{}',
    primary_hospital TEXT,
    address TEXT,
    phone TEXT,
    fee TEXT,
    bmdc_number TEXT,
    image_url TEXT,
    chambers JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_directory_doctors_city ON public.directory_doctors (city);
CREATE INDEX IF NOT EXISTS idx_directory_doctors_specialty ON public.directory_doctors (specialty);
CREATE INDEX IF NOT EXISTS idx_directory_doctors_name ON public.directory_doctors (name);

ALTER TABLE public.directory_doctors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS directory_doctors_select_all ON public.directory_doctors;
CREATE POLICY directory_doctors_select_all ON public.directory_doctors
    FOR SELECT USING (true);

COMMIT;
