# Cloudflare deployment

Production branch: main. Build: `npm run check`. Deploy: `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy`.

The Cloudflare build token must have D1 write permission. Verify migration and deployment in the Cloudflare build log before testing authentication. This commit triggers a fresh build if automatic deployment is enabled.
