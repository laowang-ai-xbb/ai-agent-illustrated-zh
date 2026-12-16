# -*- coding: utf-8 -*-
"""把原始教程及其修复后的小工具源码/zip 同步到 ai-agent-illustrated-zh。"""
import base64
import http.client
import json
import os
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = 'laowang-ai-xbb/ai-agent-illustrated-zh'
API = 'https://api.github.com/repos/%s/contents' % REPO


def gh_token():
    out = subprocess.run(
        ['git', 'credential', 'fill'],
        input='protocol=https\nhost=github.com\n\n', capture_output=True, text=True,
        check=True, timeout=15
    ).stdout
    for line in out.splitlines():
        if line.startswith('password='):
            return line.split('=', 1)[1]
    raise RuntimeError('no github token via credential fill')


TOKEN = gh_token()


def api(url, method='GET', data=None):
    body = json.dumps(data, ensure_ascii=False).encode('utf-8') if data is not None else None
    for attempt in range(3):
        req = urllib.request.Request(url, data=body, method=method)
        req.add_header('Authorization', 'token ' + TOKEN)
        req.add_header('Accept', 'application/vnd.github+json')
        req.add_header('User-Agent', 'workbuddy-original-tutorial-deploy')
        if data is not None:
            req.add_header('Content-Type', 'application/json')
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.status, json.loads(r.read().decode('utf-8') or '{}')
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read().decode('utf-8') or '{}')
        except (http.client.IncompleteRead, ConnectionError, TimeoutError,
                urllib.error.URLError) as exc:
            if attempt == 2:
                return 502, {'message': 'network retries exhausted: %s' % exc}
            time.sleep(1 + attempt)
    return 502, {'message': 'network retries exhausted'}


def upload(local, remote, message):
    dest = API + '/' + urllib.parse.quote(remote, safe='/')
    status, current = api(dest)
    # GET 偶发网络失败时，不能把“没拿到 sha”误当成新建文件；重试到拿到明确结论。
    for _ in range(3):
        if status in (200, 404):
            break
        time.sleep(1)
        status, current = api(dest)
    sha = current.get('sha') if status == 200 else None
    with open(os.path.join(ROOT, local), 'rb') as f:
        content = base64.b64encode(f.read()).decode('ascii')
    payload = {'message': message, 'content': content, 'branch': 'main'}
    if sha:
        payload['sha'] = sha
    status, response = api(dest, 'PUT', payload)
    ok = status in (200, 201)
    print(('OK  ' if ok else 'FAIL'), status, remote, flush=True)
    if not ok:
        print(json.dumps(response, ensure_ascii=False)[:300], flush=True)
    return ok


JOBS = [
    ('AI智能体零基础学习教程.html', 'AI智能体零基础学习教程.html', 'fix: 共享教程存储、答题与收藏安全修复'),
    ('AI智能体零基础学习教程.html', 'index.html', 'fix: Pages 根入口同步'),
    ('AI智能体零基础学习教程-小红书小工具.zip', 'AI智能体零基础学习教程-小红书小工具.zip', 'fix: 小工具 zip 内代码同步'),
    ('minitool/index.html', 'minitool/index.html', 'fix: 小工具入口'),
    ('minitool/app.js', 'minitool/app.js', 'fix: 小工具脚本'),
    ('minitool/avatar.png', 'minitool/avatar.png', 'chore: 小工具头像'),
    ('sync_minitool.py', 'sync_minitool.py', 'chore: 小工具打包脚本'),
    ('regression.cjs', 'regression.cjs', 'chore: 原始教程回归测试'),
]

if __name__ == '__main__':
    failed = [remote for local, remote, msg in JOBS if not upload(local, remote, msg)]
    print('done' if not failed else 'failed: ' + ', '.join(failed), flush=True)
    raise SystemExit(1 if failed else 0)
