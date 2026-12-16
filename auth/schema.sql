-- Run once in a new Supabase project, before enabling registration.
begin;
create table public.si_admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.si_admins enable row level security;
revoke all on public.si_admins from anon, authenticated;
create function public.si_is_admin() returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.si_admins where user_id=auth.uid()) $$;
revoke all on function public.si_is_admin() from public;
grant execute on function public.si_is_admin() to authenticated;
create table public.si_requests (
 user_id uuid primary key references auth.users(id) on delete cascade,
 first_name text not null check(char_length(trim(first_name)) between 1 and 100),
 last_name text not null check(char_length(trim(last_name)) between 1 and 100),
 document_id text not null check(char_length(trim(document_id)) between 3 and 40),
 whatsapp text not null check(whatsapp ~ '^\+[0-9]{7,15}$'),
 notes text not null default '' check(char_length(notes)<=2000),
 consent_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 status text not null default 'pending' check(status in ('pending','approved','rejected','revoked')),
 member_code uuid unique,
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id)
);
alter table public.si_requests enable row level security;
revoke all on public.si_requests from anon, authenticated;
grant select on public.si_requests to authenticated;
grant insert(user_id,first_name,last_name,document_id,whatsapp,notes) on public.si_requests to authenticated;
create policy si_read on public.si_requests for select to authenticated using (user_id=auth.uid() or public.si_is_admin());
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('si-faces','si-faces',false,5242880,array['image/jpeg','image/png','image/webp']);
create policy si_face_upload on storage.objects for insert to authenticated with check(bucket_id='si-faces' and name=auth.uid()::text||'/face' and not exists(select 1 from public.si_requests where user_id=auth.uid()));
create policy si_face_read on storage.objects for select to authenticated using(bucket_id='si-faces' and (name=auth.uid()::text||'/face' or public.si_is_admin()));
create policy si_face_retry on storage.objects for delete to authenticated using(bucket_id='si-faces' and name=auth.uid()::text||'/face' and not exists(select 1 from public.si_requests where user_id=auth.uid()));
create policy si_submit on public.si_requests for insert to authenticated with check(user_id=auth.uid() and status='pending' and exists(select 1 from storage.objects where bucket_id='si-faces' and name=auth.uid()::text||'/face'));
create table public.si_review_log (id bigint generated always as identity primary key, applicant uuid not null, reviewer uuid not null, previous_status text not null, new_status text not null, reviewed_at timestamptz not null default now());
alter table public.si_review_log enable row level security;
revoke all on public.si_review_log from anon, authenticated;
grant select on public.si_review_log to authenticated;
create policy si_log_admin on public.si_review_log for select to authenticated using(public.si_is_admin());
create function public.si_review(applicant uuid, decision text) returns void language plpgsql security definer set search_path='' as $$
declare old_status text;
begin
 if not public.si_is_admin() then raise exception 'Forbidden'; end if;
 if decision not in ('approved','rejected','revoked') then raise exception 'Invalid decision'; end if;
 select status into old_status from public.si_requests where user_id=applicant for update;
 if not found then raise exception 'Unknown request'; end if;
 if not ((old_status='pending' and decision in ('approved','rejected')) or (old_status='approved' and decision='revoked')) then raise exception 'Invalid transition'; end if;
 update public.si_requests set status=decision,member_code=case when decision='approved' then gen_random_uuid() else null end,reviewed_by=auth.uid(),reviewed_at=now() where user_id=applicant;
 insert into public.si_review_log(applicant,reviewer,previous_status,new_status) values(applicant,auth.uid(),old_status,decision);
end $$;
revoke all on function public.si_review(uuid,text) from public;
grant execute on function public.si_review(uuid,text) to authenticated;
create function public.si_admin_requests() returns table(user_id uuid,email text,first_name text,last_name text,document_id text,whatsapp text,notes text,status text,member_code uuid,created_at timestamptz) language plpgsql security definer set search_path='' as $$
begin
 if not public.si_is_admin() then raise exception 'Forbidden'; end if;
 return query select r.user_id,u.email::text,r.first_name,r.last_name,r.document_id,r.whatsapp,r.notes,r.status,r.member_code,r.created_at from public.si_requests r join auth.users u on u.id=r.user_id order by r.created_at desc;
end $$;
revoke all on function public.si_admin_requests() from public;
grant execute on function public.si_admin_requests() to authenticated;
create function public.si_has_access() returns boolean language sql stable security definer set search_path='' as $$ select public.si_is_admin() or exists(select 1 from public.si_requests where user_id=auth.uid() and status='approved') $$;
revoke all on function public.si_has_access() from public;
grant execute on function public.si_has_access() to authenticated;
commit;
-- Bootstrap master manually in SQL editor after creating and verifying the administrator account:
-- insert into public.si_admins(user_id) select id from auth.users where email='ADMIN_EMAIL' and email_confirmed_at is not null;
-- Member code is an identifier, not an authentication secret.
