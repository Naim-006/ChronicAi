-- Allow 'admin' as a valid account_type in public.accounts
BEGIN;

ALTER TABLE public.accounts
  DROP CONSTRAINT IF EXISTS accounts_account_type_check;

ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_account_type_check
  CHECK (account_type IN ('patient', 'doctor', 'admin'));

COMMIT;
