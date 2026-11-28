#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把灾难恢复包（actors.db / wb_imgmap.json）中的存量数据导入 Supabase。

图片无需重新上传：恢复包里的 wb_imgmap.json 记录了 358 张图
在 WorkBuddy 图床的永久直链，导入时直接替换原相对路径。

用法：
  python3 scripts/import_records.py \
    --db data/actors.db \
    --imgmap data/wb_imgmap.json \
    --url https://xxxx.supabase.co \
    --key <anon_key>

可重复执行：按原始记录 id 幂等（client_key=import:<原id>，已存在则跳过）。
"""
import argparse
import json
import os
import sqlite3
import sys
import time
import urllib.request


def api(url, key, method="GET", data=None, headers=None):
    h = {"apikey": key, "Authorization": "Bearer " + key}
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, data=data, method=method, headers=h)
    return urllib.request.urlopen(req, timeout=60)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default="data/actors.db")
    ap.add_argument("--imgmap", default="data/wb_imgmap.json")
    ap.add_argument("--url", required=True, help="Supabase Project URL")
    ap.add_argument("--key", required=True, help="Supabase anon key")
    ap.add_argument("--delay", type=float, default=0.2)
    args = ap.parse_args()
    sb_url = args.url.rstrip("/")

    imgmap = {}
    if os.path.exists(args.imgmap):
        for k, v in json.load(open(args.imgmap, encoding="utf-8")).items():
            imgmap[os.path.basename(k)] = v.get("url", "")

    db = sqlite3.connect(args.db)
    db.row_factory = sqlite3.Row
    rows = db.execute("select * from records order by created_ms asc").fetchall()
    total = len(rows)
    print("待导入记录：", total, "，图片映射：", len(imgmap))

    ok = skip = miss = 0
    for i, r in enumerate(rows):
        imgs = []
        try:
            raw = json.loads(r["images"] or "[]")
        except Exception:
            raw = []
        for im in raw:
            url = im.get("imageUrl", "")
            fname = os.path.basename(url.split("?")[0])
            if url.startswith("/uploads/") and fname in imgmap:
                imgs.append({"title": im.get("title", ""), "imageUrl": imgmap[fname]})
            elif url.startswith("http"):
                imgs.append(im)
            else:
                miss += 1
        data = {
            "演员名称": r["actor"] or "",
            "性别": r["gender"] or "",
            "场景": r["scene"] or "",
            "拍摄项目": r["project"] or "",
            "链接": r["links"] or "",
            "备注": r["note"] or "",
            "图片": imgs,
            "提交时间": r["created_at"] or "",
            "录入人": r["operator"] or "",
        }
        body = {"client_key": "import:" + str(r["id"]), "data": data}
        # 幂等检查
        ck = "import:" + str(r["id"])
        dup = api(sb_url + "/rest/v1/records?select=id&client_key=eq." + ck,
                  args.key)
        if json.loads(dup.read()):
            skip += 1
            continue
        resp = api(sb_url + "/rest/v1/records", args.key, method="POST",
                   data=json.dumps(body).encode("utf-8"),
                   headers={"Content-Type": "application/json",
                            "Prefer": "return=minimal"})
        if resp.status in (200, 201):
            ok += 1
        else:
            print("[warn] 第 %d 条失败 HTTP %s" % (i + 1, resp.status))
        time.sleep(args.delay)
        if (i + 1) % 20 == 0:
            print("进度: %d/%d" % (i + 1, total))
    print("完成：新导入 %d，已存在跳过 %d，共 %d；缺图 %d 张"
          % (ok, skip, total, miss))
    sys.exit(0)


if __name__ == "__main__":
    main()
