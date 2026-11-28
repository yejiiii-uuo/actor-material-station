/**
 * 演员素材收集台 —— 云数据库配置
 *
 * 1. 注册 Supabase（免费）：https://supabase.com
 * 2. 新建项目后，进入 Project Settings → API，拿到：
 *    - Project URL   → 填到 url
 *    - anon public key → 填到 anonKey
 * 3. 先在 Supabase 的 SQL Editor 里执行 supabase-setup.sql
 * 4. 把下面两个值填好，部署即生效（GitHub Pages / 任意静态托管）
 */
window.SUPA_CONFIG = {
  url: "https://ffrfloxfoprsbsxfytbx.supabase.co",
  anonKey: "sb_publishable_Y6clJ1ErPs-mp4324JGYHA_DhZR8f9W",
  /* 访问密码（前台进入用）与后台管理密码，与原版一致。
     注意：静态托管下密码校验在浏览器端完成，仅起门禁作用，
     数据安全边界等同于「链接发给谁谁能用」。 */
  accessPassword: "rty888",
  adminPassword: "rty333"
};
