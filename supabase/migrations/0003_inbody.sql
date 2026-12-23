-- 0003_inbody: 회원별 인바디 결과지 사진과 측정일. 데이터를 지우는 문장은 없다. 두 번 실행해도 안전하다.
-- 사진 파일은 기존 비공개 버킷 pt-files에 두고, 여기에는 파일 위치만 적는다.

begin;

create table if not exists public.inbody_photos (
  id uuid primary key,
  trainer_id uuid not null,
  member_id uuid not null,
  measured_on date not null, -- 올린 날이 아니라 결과지에 적힌 측정일
  path text not null,
  created_at timestamptz not null default now(),
  foreign key (trainer_id, member_id) references public.members (trainer_id, id) on delete cascade
);
create index if not exists inbody_photos_member_idx on public.inbody_photos (member_id);

alter table public.inbody_photos enable row level security;
revoke all on public.inbody_photos from anon, authenticated;
grant select, insert, update, delete on public.inbody_photos to service_role;

commit;

notify pgrst, 'reload schema';
