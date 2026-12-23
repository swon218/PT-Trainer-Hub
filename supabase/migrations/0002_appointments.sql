-- 0002_appointments: PT 일정(앞으로 할 수업). 데이터를 지우는 문장은 없다. 두 번 실행해도 안전하다.
-- 완료·노쇼는 저장하지 않는다. 같은 회원, 같은 날짜의 pt_sessions 기록으로 알 수 있다.

begin;

create table if not exists public.appointments (
  id uuid primary key,
  trainer_id uuid not null,
  member_id uuid not null,
  day date not null,
  start_time time not null, -- 트레이너가 있는 곳의 시각 그대로
  duration_min int not null check (duration_min between 10 and 300),
  memo text,
  created_at timestamptz not null default now(),
  foreign key (trainer_id, member_id) references public.members (trainer_id, id) on delete cascade
);
create index if not exists appointments_trainer_day_idx on public.appointments (trainer_id, day);
create index if not exists appointments_member_idx on public.appointments (member_id);

alter table public.appointments enable row level security;
revoke all on public.appointments from anon, authenticated;
grant select, insert, update, delete on public.appointments to service_role;

commit;

notify pgrst, 'reload schema';
