-- 10_yuri.sql の表を、ログインした本人がアプリから読み書きできるようにする（中身は RLS で本人の分だけ）
grant select, insert, update, delete on public.rulebooks, public.standards, public.paragraphs, public.summaries, public.scenes, public.scene_paragraphs, public.scene_standards, public.questions, public.question_links, public.encounters, public.revisions, public.checks to authenticated;
grant select on public.standard_progress, public.scene_progress, public.standard_heat to authenticated;
