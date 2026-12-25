#!/bin/sh
# Publishes the last commit to Cloudflare Pages. Run `npx wrangler login` once first.
# Only committed site files go up, so the tools and the source cache never do.
set -e
cd "$(dirname "$0")/.."
rm -rf dist && mkdir dist
git archive HEAD index.html 404.html sw.js manifest.webmanifest LICENSE app data fonts icons | tar -x -C dist
npx -y wrangler@4 pages deploy dist --project-name "${PROJECT:-selah-bible}" --branch main --commit-dirty=true
