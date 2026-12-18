#!/usr/bin/env python3
"""既存Composeで旧user/srcと追加テストを照合する。終了時に必ず元のsourceへ戻す。

リポジトリルートで python3 user/tests/fetcher/compare-base.py [--real-e2e | --real-paths]。
比較対象はレビュー時の固定base。user/srcに未コミット変更があれば中止する。
テストは現在のbranchのものを使う。新しいguardの単体試験は比較対象に含めない。
同じcheckoutを使う他の作業・テストとは同時実行しないこと。
"""
import subprocess
import sys
from pathlib import Path

BASE = 'b5a31ef26'
ROOT = Path(__file__).resolve().parents[3]

def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)

def main():
    if git('status', '--porcelain', '--', 'user/src').strip():
        raise SystemExit('user/src has uncommitted changes; refusing to replace sources')
    paths = git('diff', '--name-only', BASE + '...HEAD', '--', 'user/src').decode().splitlines()
    originals = {}
    try:
        for name in paths:
            # baseに存在しないuseSubmitGuardはテストのimport解決用に残す。
            exists = subprocess.run(['git', 'cat-file', '-e', BASE + ':' + name], cwd=ROOT, capture_output=True)
            if exists.returncode:
                continue
            path = ROOT / name
            originals[path] = path.read_bytes()
            path.write_bytes(git('show', BASE + ':' + name))
        command = ['docker', 'compose', 'exec', '-T', '-e', 'FETCHER_STRICT_COMPAT=1', 'user', 'pnpm', 'test:unit',
                   'tests/fetcher/form-consumers.test.tsx', 'tests/fetcher/food-product.test.tsx',
                   'tests/fetcher/submission-guards.test.tsx', '-t',
                   '既知の回帰|既存不具合|団体フォーム|ステージオプション|広報|既存副代表|HTTP失敗時']
        unit = subprocess.run(command, cwd=ROOT).returncode
        e2e = 0
        if '--real-e2e' in sys.argv or '--real-paths' in sys.argv:
            e2e = subprocess.run(['docker', 'compose', 'exec', '-T', '-e', 'PLAYWRIGHT_API_BASE_URL=http://api:3000',
                '-e', 'NEXT_PUBLIC_IMGUR_CLIENT_ID=fetcher-e2e-mock-client',
                'user', 'pnpm', 'exec', 'playwright', 'test',
                *(['e2e/fetcher-real-paths.spec.ts'] if '--real-paths' in sys.argv else
                  ['e2e/cooking-process-order.spec.ts', 'e2e/resubmission-status.spec.ts', 'e2e/resubmission-real-flow.spec.ts']),
                '--workers=1'], cwd=ROOT).returncode
        return unit or e2e
    finally:
        for path, content in originals.items():
            path.write_bytes(content)
        print('Restored current user/src (' + str(len(originals)) + ' files).', flush=True)

if __name__ == '__main__':
    sys.exit(main())
