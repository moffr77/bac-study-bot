#!/bin/bash
# Restore the previous live worker (v7w). One command, no thinking, works with the vault token.
TOK=$(cat $HOME/.cloudflare-token)
cd ./deploy || exit 1
CLOUDFLARE_API_TOKEN="$TOK" npx --prefix /tmp/wr wrangler deploy --config ./deploy/wrangler.rollback.toml 2>&1 | tail -8
