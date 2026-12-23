-- 0001_init: 전체 테이블, 인덱스, RLS, 권한, 비공개 파일 버킷.
-- 데이터를 지우는 문장은 없다. 두 번 실행해도 안전하다.
-- 모든 자식 테이블은 (trainer_id, …) 복합 외래키로 묶여, 다른 트레이너의 행에는 DB 차원에서도 연결할 수 없다.

begin;

create table if not exists public.trainers (
  id uuid primary key references auth.users (id),
  name text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  id uuid primary key,
  trainer_id uuid not null references public.trainers (id),
  name text not null check (char_length(name) between 1 and 60),
  phone text not null check (phone ~ '^01[016789][0-9]{7,8}$'),
  blocked boolean not null default false,
  gender text check (gender in ('남', '여')),
  birth_year int check (birth_year between 1900 and 2100),
  height_cm numeric(4, 1) check (height_cm > 0),
  goal text check (goal in ('다이어트', '근력·근비대', '체형교정', '재활', '기타')),
  target_weight numeric(4, 1) check (target_weight > 0),
  target_body_fat numeric(4, 1) check (target_body_fat between 0 and 100),
  injury_notes text,
  experience text,
  start_date date,
  photo_consent_at timestamptz,
  ai_consent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (trainer_id, id),
  constraint members_phone_key unique (trainer_id, phone)
);

create table if not exists public.groups (
  id uuid primary key,
  trainer_id uuid not null references public.trainers (id),
  name text not null check (char_length(name) between 1 and 40),
  color text not null default 'green' check (color in ('green', 'blue', 'orange', 'purple')),
  created_at timestamptz not null default now(),
  unique (trainer_id, id),
  constraint groups_name_key unique (trainer_id, name)
);

create table if not exists public.memberships (
  trainer_id uuid not null,
  group_id uuid not null,
  member_id uuid not null,
  primary key (group_id, member_id),
  foreign key (trainer_id, group_id) references public.groups (trainer_id, id) on delete cascade,
  foreign key (trainer_id, member_id) references public.members (trainer_id, id) on delete cascade
);
create index if not exists memberships_member_idx on public.memberships (member_id);
create index if not exists memberships_trainer_idx on public.memberships (trainer_id);

create table if not exists public.messages (
  id uuid primary key, -- 화면이 만든 requestId. 같은 요청이 두 번 와도 한 번만 저장된다.
  trainer_id uuid not null references public.trainers (id),
  body text not null check (char_length(body) between 1 and 2000),
  group_names jsonb not null,
  created_at timestamptz not null default now(),
  unique (trainer_id, id)
);
create index if not exists messages_trainer_created_idx on public.messages (trainer_id, created_at desc);

create table if not exists public.batches (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null,
  message_id uuid not null,
  position int not null,
  recipients jsonb not null,
  status text not null default 'ready' check (status in ('ready', 'unknown', 'sent', 'not_sent')),
  opened_at timestamptz,
  confirmed_at timestamptz,
  unique (message_id, position),
  foreign key (trainer_id, message_id) references public.messages (trainer_id, id) on delete cascade
);

create table if not exists public.drafts (
  trainer_id uuid primary key references public.trainers (id),
  body text not null check (char_length(body) <= 2000),
  group_ids jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.pt_packages (
  id uuid primary key,
  trainer_id uuid not null,
  member_id uuid not null,
  total_sessions int not null check (total_sessions between 1 and 1000),
  prior_sessions int not null default 0,
  paid_on date,
  price int check (price >= 0),
  expires_on date,
  memo text,
  created_at timestamptz not null default now(),
  check (prior_sessions between 0 and total_sessions),
  unique (trainer_id, member_id, id),
  foreign key (trainer_id, member_id) references public.members (trainer_id, id) on delete cascade
);

create table if not exists public.pt_sessions (
  id uuid primary key,
  trainer_id uuid not null,
  member_id uuid not null,
  package_id uuid not null,
  session_no int not null check (session_no >= 1),
  session_date date not null,
  status text not null default 'done' check (status in ('done', 'no_show')),
  condition int check (condition between 1 and 5),
  pain text,
  weight numeric(4, 1) check (weight > 0),
  body_fat numeric(4, 1) check (body_fat between 0 and 100),
  muscle numeric(4, 1) check (muscle > 0),
  calories int check (calories >= 0),
  duration_min int check (duration_min >= 0),
  avg_heart_rate int check (avg_heart_rate >= 0),
  intensity text,
  trainer_memo text,
  diet_memo text,
  homework text,
  report_path text,
  shared_at timestamptz,
  created_at timestamptz not null default now(),
  unique (trainer_id, member_id, id),
  constraint pt_sessions_no_key unique (package_id, session_no),
  foreign key (trainer_id, member_id, package_id)
    references public.pt_packages (trainer_id, member_id, id) on delete cascade
);
create index if not exists pt_sessions_member_date_idx on public.pt_sessions (member_id, session_date desc);

create table if not exists public.session_exercises (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null,
  member_id uuid not null,
  session_id uuid not null,
  position int not null,
  name text not null check (char_length(name) between 1 and 60),
  body_part text not null check (body_part in ('하체', '가슴', '등', '어깨', '팔', '코어', '유산소', '기타')),
  weight_kg numeric(5, 1) check (weight_kg >= 0),
  sets int check (sets >= 0),
  reps int check (reps >= 0),
  memo text,
  created_at timestamptz not null default now(),
  foreign key (trainer_id, member_id, session_id)
    references public.pt_sessions (trainer_id, member_id, id) on delete cascade
);
create index if not exists session_exercises_session_idx on public.session_exercises (session_id);
create index if not exists session_exercises_recent_idx on public.session_exercises (trainer_id, created_at desc);

create table if not exists public.session_photos (
  id uuid primary key,
  trainer_id uuid not null,
  member_id uuid not null,
  session_id uuid not null,
  position int not null,
  path text not null,
  kind text not null default '운동 자세' check (kind in ('운동 자세', '체형', '인바디 결과지', '식단')),
  exercise_name text,
  angle text check (angle in ('정면', '측면', '후면')),
  feedback text,
  in_report boolean not null default true, -- 체형 사진은 화면에서 기본 false로 저장한다.
  created_at timestamptz not null default now(),
  foreign key (trainer_id, member_id, session_id)
    references public.pt_sessions (trainer_id, member_id, id) on delete cascade
);
create index if not exists session_photos_session_idx on public.session_photos (session_id);
create index if not exists session_photos_member_idx on public.session_photos (member_id);

-- 묶음별 진행 현황. used = 등록 전에 이미 진행한 회차 + 이 묶음의 수업 수(노쇼 포함).
create or replace view public.package_progress with (security_invoker = true) as
select p.*,
       p.prior_sessions + count(s.id)::int as used,
       max(s.session_date) as last_date
from public.pt_packages p
left join public.pt_sessions s on s.package_id = p.id
group by p.id;

-- RLS는 켜고 정책은 만들지 않는다: 공개 키로는 아무것도 읽거나 쓸 수 없다.
alter table public.trainers enable row level security;
alter table public.members enable row level security;
alter table public.groups enable row level security;
alter table public.memberships enable row level security;
alter table public.messages enable row level security;
alter table public.batches enable row level security;
alter table public.drafts enable row level security;
alter table public.pt_packages enable row level security;
alter table public.pt_sessions enable row level security;
alter table public.session_exercises enable row level security;
alter table public.session_photos enable row level security;

-- 새 Supabase 프로젝트는 테이블 권한을 자동으로 주지 않으므로 서버 키(service_role)에만 직접 준다.
revoke all on
  public.trainers, public.members, public.groups, public.memberships, public.messages, public.batches,
  public.drafts, public.pt_packages, public.pt_sessions, public.session_exercises, public.session_photos,
  public.package_progress
from anon, authenticated;
grant select, insert, update, delete on
  public.trainers, public.members, public.groups, public.memberships, public.messages, public.batches,
  public.drafts, public.pt_packages, public.pt_sessions, public.session_exercises, public.session_photos
to service_role;
grant select on public.package_progress to service_role;

-- 사진과 리포트 이미지를 담는 비공개 버킷(파일당 10MB, JPEG/PNG만).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pt-files', 'pt-files', false, 10485760, array['image/jpeg', 'image/png'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

commit;

notify pgrst, 'reload schema';
