-- ============================================================
-- 演员素材收集台 · Supabase 初始化脚本
-- 使用方法：Supabase 控制台 → SQL Editor → 粘贴全部内容 → Run
-- 只需执行一次
-- ============================================================

-- 1. 素材记录表
create table if not exists public.records (
  id uuid primary key default gen_random_uuid(),
  client_key text,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.records enable row level security;

drop policy if exists "records_select" on public.records;
drop policy if exists "records_insert" on public.records;
drop policy if exists "records_delete" on public.records;

create policy "records_select" on public.records
  for select to anon, authenticated using (true);
create policy "records_insert" on public.records
  for insert to anon, authenticated with check (true);
create policy "records_delete" on public.records
  for delete to anon, authenticated using (true);

-- 2. 看板配置表（标题、场景、拍摄项目、看板卡片）
create table if not exists public.settings (
  id int primary key,
  data jsonb not null default '{}'::jsonb
);

alter table public.settings enable row level security;

drop policy if exists "settings_select" on public.settings;
drop policy if exists "settings_update" on public.settings;
create policy "settings_select" on public.settings
  for select to anon, authenticated using (true);
create policy "settings_update" on public.settings
  for update to anon, authenticated using (true) with check (true);

-- 3. 写入看板配置（按旧应用数据重建，可在 Supabase 表编辑器里随时改）
insert into public.settings (id, data) values (
  1,
  '{"title": "演员素材收集台", "intro": "按「性别 → 演员 → 场景 → 拍摄项目」录入，每次提交一个项目的素材包，可添加多张图片和多个链接。下方看板自动按演员去重统计。", "scenes": [{"name": "美容院", "projects": ["美容院·好皮肤", "美容院·差皮肤面诊", "美容院·美容上脸", "美容院买单"]}, {"name": "居家", "projects": ["居家·居家护肤"]}, {"name": "室外", "projects": ["室外·外景"]}, {"name": "通用", "projects": ["好皮肤", "情绪类"]}], "cards": [{"name": "美容院拍过", "sub": "含好皮肤 / 差皮肤面诊 / 美容上脸", "all": false, "projects": ["美容院·好皮肤", "美容院·差皮肤面诊", "美容院·美容上脸"]}, {"name": "居家护肤", "sub": "居家 · 居家护肤", "all": false, "projects": ["居家·居家护肤"]}, {"name": "好皮肤", "sub": "美容院好皮肤 / 好皮肤特写", "all": false, "projects": ["美容院·好皮肤", "好皮肤"]}, {"name": "情绪类", "sub": "情绪类素材", "all": false, "projects": ["情绪类"]}, {"name": "全套都拍过", "sub": "全部拍摄项目都有记录", "all": true, "projects": []}], "minis": [{"name": "演员总数", "type": "all"}, {"name": "男演员", "type": "gender:男"}, {"name": "女演员", "type": "gender:女"}, {"name": "室外拍过", "type": "project:室外·外景"}], "labels": {"genders": ["女", "男"], "genderSuffix": "演员", "unitActor": "演员", "fGender": "性别", "fActor": "演员名称", "fScene": "场景", "fProject": "拍摄项目", "fPhotos": "图片（可多张）", "fLinks": "链接（可多条）", "fNote": "备注", "secStats": "总看板", "secForm": "上传素材", "secList": "素材总览", "secHow": "怎么填", "btnSubmit": "保存素材", "btnAddLink": "+ 添加一条链接", "btnBatch": "批量粘贴链接", "btnBatchOk": "提取并添加", "btnBatchCancel": "收起", "searchPlaceholder": "搜索演员名称", "emptyList": "还没有素材，先在上方「上传素材」里提交第一条吧。", "badge": "素材库 · 实时统计", "hintStats": "点击卡片可查看对应演员名单 · 数据随提交实时更新", "hintForm": "一次提交 = 一位演员的一个拍摄项目", "dropBig": "点击选择 / 拖拽 / 直接 Ctrl+V 粘贴截图", "linkPlaceholder": "直接 Ctrl+V 粘贴网址，一次粘多条会自动拆开", "notePlaceholder": "选填，例如拍摄日期、素材说明、注意事项", "hintList": "点演员看全部 · 点亮标签只看该项目 ·", "tipForm": "一个密码即可：进入本页、提交素材、上传图片都用同一个访问密码，不需要任何账号登录。所有素材保存在本应用自己的数据库里，团队多人同时录入会即时汇总。", "dropSmall": "支持 JPG / PNG / WEBP / GIF，单张不超过 12MB，可反复追加；截图或复制的图片直接粘贴即可", "batchPlaceholder": "把一整段文字或一堆链接粘到这里，自动提取其中的网址（混在文字里、每行一条都行）", "ruleHow": "每个项目都能单独放多张图片和多个链接。素材总览里点演员那一栏，就能看到他的全部项目、照片和链接；点亮的「已拍」标签可只展开该项目的素材；点「展开」可看内联明细，也能删掉填错的那一条。", "footTail": "素材存放在本应用自带的数据库，一个访问密码即可录入与查看", "steps": ["先选性别，再填演员名称。同一个名字会归到同一个人名下。", "选场景后，右侧自动出现该场景下的拍摄项目。", "图片可加多张，链接可加多条，两者都支持直接 Ctrl+V 粘贴：截图 / 复制的图片直接粘；网址直接粘，一次粘多条或整段文字会自动拆成多条。", "点「保存素材」提交一条。补拍其它项目时，重复以上步骤再提交一条即可。", "上方看板、下方素材总览会立刻更新，无需手动刷新。"]}}'::jsonb
)
on conflict (id) do nothing;

-- 4. 图片存储桶（公开读、任意写入）
insert into storage.buckets (id, name, public)
values ('uploads', 'uploads', true)
on conflict (id) do nothing;

drop policy if exists "uploads_read" on storage.objects;
drop policy if exists "uploads_insert" on storage.objects;

create policy "uploads_read" on storage.objects
  for select to anon, authenticated using (bucket_id = 'uploads');
create policy "uploads_insert" on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'uploads');

-- 5. 日志表（后台的操作日志与登录记录）
create table if not exists public.logs (
  id uuid primary key default gen_random_uuid(),
  ts timestamptz not null default now(),
  kind text not null default '',
  name text not null default '',
  result text not null default '',
  action text not null default '',
  target text not null default '',
  detail text not null default '',
  ua text not null default '',
  ip text not null default ''
);

alter table public.logs enable row level security;

drop policy if exists "logs_select" on public.logs;
drop policy if exists "logs_insert" on public.logs;

create policy "logs_select" on public.logs
  for select to anon, authenticated using (true);
create policy "logs_insert" on public.logs
  for insert to anon, authenticated with check (true);

-- 6. 授权（新版 Supabase 需显式授权 anon 读写）
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.records to anon, authenticated;
grant select, insert, update on public.settings to anon, authenticated;
grant select, insert on public.logs to anon, authenticated;
grant select, insert on storage.objects to anon, authenticated;
