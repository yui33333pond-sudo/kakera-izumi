-- ユリ 作り直し（第1弾）：ルールブック・基準・項・要約・場面・疑問・改正。SQL Editor に丸ごと貼って Run（何度実行しても大丈夫）
-- 前の表（nodes・cards など）はそのまま残す。中身は消さない。

-- 1) ルールブック（出どころ）。色はアプリの設定で変えられる
create table if not exists public.rulebooks (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key     text not null,              -- kanki / jsox / kaiji / gakko / manual
  name    text not null,
  kind    text not null default 'rule',
  color   text not null,
  sort    int  not null default 0,
  primary key (user_id, key)
);

-- 2) 基準（版ごとに1行。今効いている版は is_current）
create table if not exists public.standards (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  rulebook       text not null,       -- rulebooks.key
  code           text not null,       -- 例 330
  name           text not null,
  version_label  text,                -- 例 2022年10月13日最終改正
  version_date   date,
  effective_note text,                -- 適用時期（原文のまま）
  effective_from date,                -- 切り替える日（わかるとき）
  is_current     boolean not null default true,
  pdf_url        text,
  source_file    text,                -- JICPA の PDF のファイル名（版の見分けに使う）
  sort           text not null default '',
  created_at     timestamptz not null default now(),
  unique (user_id, rulebook, code, source_file)
);

-- 3) 項（要求事項・A項・付録・前の方の範囲や定義も）
create table if not exists public.paragraphs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  standard_id uuid not null references public.standards(id) on delete cascade,
  seq         int  not null,
  kind        text not null check (kind in ('intro', 'req', 'app', 'appx')),   -- 範囲・目的・定義・適用／要求事項／A項／付録
  label       text not null,          -- 7, A12, 付録1
  heading     text,                   -- どの見出しの下か
  body        text not null,
  page        int,
  parent_id   uuid references public.paragraphs(id) on delete set null,  -- A項・付録がぶら下がる要求事項
  unique (standard_id, seq)
);
create index if not exists paragraphs_std on public.paragraphs (standard_id, seq);

-- 4) 要約（下書き／確定／注意）
create table if not exists public.summaries (
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  paragraph_id uuid primary key references public.paragraphs(id) on delete cascade,
  body         text not null,
  state        text not null default 'draft' check (state in ('draft', 'done', 'caution')),
  confirmed_at timestamptz,
  edited       boolean not null default false,
  updated_at   timestamptz not null default now()
);

-- 5) 場面
create table if not exists public.scenes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key         text not null,
  phase       text not null check (phase in ('plan', 'risk', 'resp', 'close')),
  name        text not null,
  sort        int  not null default 0,
  manual_note text,                   -- 法人マニュアルで決まるところ（印だけ。中身は入れない）
  unique (user_id, key)
);
create table if not exists public.scene_paragraphs (
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  scene_id     uuid not null references public.scenes(id) on delete cascade,
  paragraph_id uuid not null references public.paragraphs(id) on delete cascade,
  primary key (scene_id, paragraph_id)
);
create table if not exists public.scene_standards (    -- 骨組みだけの基準（J-SOX など）を場面につなぐ
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  scene_id    uuid not null references public.scenes(id) on delete cascade,
  standard_id uuid not null references public.standards(id) on delete cascade,
  note        text,
  primary key (scene_id, standard_id)
);

-- 6) 疑問
create table if not exists public.questions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body       text not null,
  answer     text,
  scene_id   uuid references public.scenes(id) on delete set null,
  count      int  not null default 1,
  last_at    date not null default current_date,
  created_at timestamptz not null default now()
);
create table if not exists public.question_links (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  question_id  uuid not null references public.questions(id) on delete cascade,
  paragraph_id uuid references public.paragraphs(id) on delete cascade,
  standard_id  uuid references public.standards(id) on delete cascade,
  what         text,
  manual       boolean not null default false,
  sort         int not null default 0
);
create table if not exists public.encounters (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  at          date not null default current_date,
  memo        text
);

-- 7) 改正のお知らせ・検知の記録
create table if not exists public.revisions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  rulebook       text not null default 'kanki',
  code           text not null,
  source_file    text not null,       -- 新しい版の PDF のファイル名
  pdf_url        text,
  published_on   date,
  effective_note text,
  compare_url    text,                -- 新旧対照表・お知らせのページ
  state          text not null default 'new' check (state in ('new', 'taken', 'done')),
  detected_at    timestamptz not null default now(),
  unique (user_id, rulebook, code, source_file)
);
create table if not exists public.checks (
  id      uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  at      timestamptz not null default now(),
  ok      boolean not null,
  note    text
);

-- 8) 本人だけ（RLS）
do $$
declare t text;
begin
  foreach t in array array['rulebooks', 'standards', 'paragraphs', 'summaries', 'scenes', 'scene_paragraphs', 'scene_standards', 'questions', 'question_links', 'encounters', 'revisions', 'checks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- 9) 軽く読むための集計（RLS はそのまま効く）
create or replace view public.standard_progress with (security_invoker = true) as
  select p.standard_id,
         count(*) filter (where p.kind = 'req')                                   as reqs,
         count(*) filter (where p.kind = 'req' and s.state = 'done')              as done,
         count(*) filter (where p.kind = 'req' and s.state = 'draft')             as drafts,
         count(*) filter (where p.kind = 'req' and s.state = 'caution')           as cautions
  from public.paragraphs p left join public.summaries s on s.paragraph_id = p.id
  group by p.standard_id;

create or replace view public.scene_progress with (security_invoker = true) as
  select sp.scene_id, count(*) as reqs, count(*) filter (where s.state = 'done') as done
  from public.scene_paragraphs sp
  join public.paragraphs p on p.id = sp.paragraph_id and p.kind = 'req'
  left join public.summaries s on s.paragraph_id = p.id
  group by sp.scene_id;

-- 基準ごとの「何度も出会った」：その基準（または項）につながる疑問の出会った回数の合計
create or replace view public.standard_heat with (security_invoker = true) as
  select x.standard_id, sum(q.count)::int as heat
  from (select distinct coalesce(l.standard_id, p.standard_id) as standard_id, l.question_id
        from public.question_links l left join public.paragraphs p on p.id = l.paragraph_id) x
  join public.questions q on q.id = x.question_id
  where x.standard_id is not null
  group by x.standard_id;

grant select on public.standard_progress, public.scene_progress, public.standard_heat to authenticated;

grant select, insert, update, delete on public.rulebooks, public.standards, public.paragraphs, public.summaries, public.scenes, public.scene_paragraphs, public.scene_standards, public.questions, public.question_links, public.encounters, public.revisions, public.checks to authenticated;
grant select on public.standard_progress, public.scene_progress, public.standard_heat to authenticated;
