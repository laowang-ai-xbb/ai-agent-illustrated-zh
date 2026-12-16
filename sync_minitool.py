# -*- coding: utf-8 -*-
"""Sync the latest standalone HTML into minitool/ and rebuild the upload zip."""
import io, os, re, shutil, zipfile

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "AI智能体零基础学习教程.html")
MINI = os.path.join(ROOT, "minitool")
ZIP = os.path.join(ROOT, "AI智能体零基础学习教程-小红书小工具.zip")

s = io.open(SRC, encoding="utf-8").read()

# 小工具视口规范
s = s.replace("width=device-width, initial-scale=1.0, viewport-fit=cover",
              "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover")

# 小工具版：去掉圆形回顶按钮（已换记笔记 FAB）
s, n2 = re.subn(r'<button class="to-top" id="toTop"[^>]*>[^<]*</button>\s*', "", s)
print("toTop removed:", n2)

# 容器禁止跳转站外：去掉外链 href，保留可见文字
s, n = re.subn(r' href="https://[^"]+"', "", s)
print("external href removed:", n)

# 脚本外置：合并全部普通 <script> 块（含无障碍 a11y 块 + 主逻辑块）；application/ld+json 是数据，保留内联
blocks = []
pattern = re.compile(r'<script(?![^>]*\btype=)[^>]*>(.*?)</script>', re.S)
def collect(m):
    blocks.append(m.group(1).strip())
    return ''
s = pattern.sub(collect, s)
script = '\n;\n'.join(b for b in blocks if b)
s = s.replace('</head>', '<script defer src="./app.js"></script>\n</head>', 1)

if not os.path.isdir(MINI):
    os.makedirs(MINI)
io.open(os.path.join(MINI, "index.html"), "w", encoding="utf-8").write(s)
io.open(os.path.join(MINI, "app.js"), "w", encoding="utf-8").write(script.strip() + "\n")
if not os.path.exists(os.path.join(MINI, "avatar.png")):
    shutil.copyfile(os.path.join(ROOT, "avatar.png"), os.path.join(MINI, "avatar.png"))

# 打包：index.html 必须在根目录
with zipfile.ZipFile(ZIP, "w", zipfile.ZIP_DEFLATED) as z:
    for name in ["index.html", "app.js", "avatar.png"]:
        z.write(os.path.join(MINI, name), name)
print("zip:", ZIP, os.path.getsize(ZIP), "bytes")
