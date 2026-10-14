-- Standalone PostgreSQL test bootstrap, never run against production.
create role anon;
create role authenticated;
create role service_role;
create schema extensions;
create extension pgcrypto with schema extensions;
create schema auth;
create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}', last_sign_in_at timestamptz);
create function auth.uid() returns uuid language sql as $$
  select nullif(current_setting('test.actor', true), '')::uuid;
$$;
create schema cron;
create schema storage;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key, bucket_id text);
create function cron.schedule(text, text, text) returns bigint language sql as $$select 1::bigint$$;
create publication supabase_realtime;
