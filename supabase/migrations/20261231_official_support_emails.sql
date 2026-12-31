-- Update default official support email for Duklo to duklo.app@gmail.com
-- Safe & idempotent: only updates row id = 1 if it still holds a legacy default email.

alter table if exists public.platform_settings
  alter column support_email set default 'duklo.app@gmail.com';

update public.platform_settings
set
  support_email = 'duklo.app@gmail.com',
  updated_at = now()
where id = 1
  and lower(coalesce(support_email, '')) in (
    '',
    'vikashometv91@gmail.com',
    'support@duklo.in',
    'hello@duklo.com',
    'support@snaporder.app'
  );
