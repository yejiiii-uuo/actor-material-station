# 演员素材收集台（GitHub 稳定版）

从原 workbuddy.host 应用迁移而来的稳定版本：页面完全保留原版交互（总看板、上传表单、素材总览、导出 CSV、自动重试、草稿、防重复提交），后端换成 Supabase 云数据库，前端托管在 GitHub Pages，**不再依赖原来会掉线的服务器**。

358 张历史图片已存在于 WorkBuddy 图床（永久直链），导入时无需重新上传。

## 目录结构

```
├── index.html              # 页面（原版前端 + 云数据库适配层）
├── admin.html              # 管理后台（原版后台 + 云数据库适配层）
├── config.js               # Supabase 连接配置 + 访问/后台密码（需填写）
├── supabase-adapter.js     # 前台 /api/* → Supabase REST 适配层
├── admin-adapter.js        # 后台 /api/admin/* → Supabase REST 适配层
├── supabase-setup.sql      # Supabase 初始化脚本（建表 + 原版看板配置 + 存储桶 + 日志表）
├── scripts/import_records.py  # 存量数据导入脚本（206 条 + 图片直链映射）
└── data/
    ├── wb_imgmap.json      # 358 张图 → WorkBuddy 图床永久直链映射
    └── wb_records.json     # 云端记录快照（灾备数据）
```

## 部署步骤

### 1. 创建 Supabase 数据库（免费）

1. 注册并登录 <https://supabase.com>，新建一个项目；
2. 进入 **SQL Editor**，把 `supabase-setup.sql` 全部内容粘贴执行（一次搞定建表、原版看板配置、图片存储桶）；
3. 进入 **Project Settings → API**，拿到 **Project URL** 和 **anon public key**；
4. 把两个值填进 `config.js`。

### 2. 导入存量数据（一次性，206 条）

```bash
python3 scripts/import_records.py \
  --url https://xxxx.supabase.co \
  --key <anon_key>
```

脚本自动完成：读取灾备数据库 → 图片相对路径替换为图床永久直链 → 写入云数据库。可重复执行（按原记录 id 幂等，不会重复导入）。

### 3. 推送到 GitHub 并开启 Pages

```bash
git init && git add . && git commit -m "演员素材收集台稳定版"
# 在 GitHub 建好仓库后：
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

然后在仓库 **Settings → Pages → Source** 选择 `main` 分支根目录，保存后获得：

```
https://<你的用户名>.github.io/<仓库名>/
```

这个地址就是新的收集台入口，分享给团队即可。以后更新只需 `git push`。

## 日常使用

- **进入页面**：填写花名 + **访问密码 `rty888`**（与原版一致，可在 `config.js` 的 `accessPassword` 修改）；
- **管理后台**：访问 `<网站地址>/admin.html`，花名 + **后台密码 `rty333`**（`config.js` 的 `adminPassword`）。可修改看板配置、修正/删除素材、查看操作日志与登录记录；
- **提交素材**：页面表单操作与原版完全一致，新上传的图片存入 Supabase Storage；
- **看板统计**：按演员去重实时统计，卡片规则与原版完全相同，可在后台或 Supabase **Table Editor → settings** 里随时调整；
- **导出备份**：页面上的「导出 CSV 备份」按钮在浏览器本地直接生成；
- **灾备**：`data/` 目录保留了全部历史数据快照，数据库随时可重建。

## 安全说明

- anon key 是公开密钥（等同于原应用的访问链接 + 团队共享密码模型）；密码校验在浏览器端完成，仅起门禁作用——拿到链接和密码的人都能录入；
- 如需更严格的权限（比如后台密码服务端校验、按人限权），可以后续接入 Supabase Auth；
- 后台的「操作记录 / 登录记录」保存在 Supabase 的 `logs` 表，可在 Table Editor 里查看或清理。
