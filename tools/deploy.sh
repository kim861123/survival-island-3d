#!/bin/sh
# GitHub 저장소가 생긴 뒤 1회 실행: push → Pages 활성화 → 빌드 완료 대기
set -e
export PATH="/workspace/.node/node-v22.14.0-linux-x64/bin:$PATH"
cd /workspace/work/survival_island_3d
REPO=kim861123/survival-island-3d
git remote get-url origin >/dev/null 2>&1 || git remote add origin "https://github.com/$REPO.git"
git push -u origin main
# GitHub Pages (main 브랜치 루트) 활성화 — 이미 있으면 무시
gh api --method POST "repos/$REPO/pages" -F 'source[branch]=main' -F 'source[path]=/' >/dev/null 2>&1 || true
gh api --method PUT "repos/$REPO/pages" -F 'source[branch]=main' -F 'source[path]=/' >/dev/null 2>&1 || true
gh api "repos/$REPO/pages" --jq '{url: .html_url, status: .status, branch: .source.branch, path: .source.path}'
