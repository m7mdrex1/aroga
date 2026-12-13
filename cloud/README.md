# Aroga Inbox deployment

Inbox uses a dedicated private R2 Standard bucket, one Worker and one SQLite-backed Durable Object. Keep Workers on the Free plan when the goal is to avoid paid request overages. The 9 GB default includes incomplete transfers and is configurable downward. Keep the bucket dedicated to this Worker because its storage ledger tracks writes made through Inbox.

R2 Free includes 10 GB-month, 1 million Class A operations and 10 million Class B operations each month. Workers Free allows 100,000 requests a day per account. The Worker also stops Inbox at 900,000 Class A and 9 million Class B operations per UTC calendar month. Configure budget alerts in **Manage Account → Billing → Billable Usage → Create budget alert**. Other Cloudflare resources share account allowances. [R2 pricing](https://developers.cloudflare.com/r2/pricing/) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Budget alerts](https://developers.cloudflare.com/billing/manage/budget-alerts/)

## In-app setup

Start on Windows in **Inbox → Connect**. If the computer already has a connection, use **Inbox → Settings → Change connection**. The wizard confirms which Cloudflare account to use, prepares private Standard storage, publishes Inbox, and checks the connection. If Cloudflare requires R2 activation, the storage step links to the account's R2 page. If a Worker named `aroga-inbox` already exists, the wizard offers to pair or use its existing credentials without overwriting it.

Choose **Sign in to Cloudflare** on builds with a registered Aroga OAuth client. On other builds, the authorization step opens a Cloudflare form pre-filled with Account Settings Read, Workers Scripts Edit, and Workers R2 Storage Edit. Follow the numbered instructions in Aroga to scope the token to your Cloudflare account and paste it once. The app uses it in memory for provisioning and creates a separate credential for Inbox transfers.

After Windows is connected, select **Connect your phone**. This action is also in **Inbox → Settings**. On your phone, select the **Inbox** shortcut, tap **Connect**, and follow the prompts to enter the one-time code within five minutes. Pairing requires a current Inbox Worker using `workers.dev`. If you already use a Worker that predates pairing, choose **Use my Worker URL and token** or update the Worker while keeping its current secret.

## Page sync and live Inbox

- On an already connected installation, select **Settings → Inbox → Update Inbox Worker**, or start page sync and use the update action when prompted. Select the owning Cloudflare account and a seven-day expiration in the token form. The in-app update replaces only the code of an Aroga-installed Worker. It preserves bindings, the Inbox secret, R2 data and scheduled cleanup. A manually installed Worker can be redeployed with its existing Wrangler configuration and secret.
- Start on the phone or computer that already has the intended workspace at **Settings → Page sync → Start with this device**. Keep the sync key private. On the other device, open **Join an existing workspace** and enter that key. Leave **Keep pages already on this device** checked to combine the workspaces. Uncheck it to adopt the shared pages and retain a local recovery copy of the prior workspace.
- The Worker stores opaque, revisioned snapshots in its existing SQLite Durable Object. Clients compress and authenticate snapshots with AES-GCM. The sync key is separate from the Inbox token, stays with the paired devices, and is excluded from exported backups. Inbox retention applies to Inbox files only.
- The live connection uses Cloudflare's WebSocket Hibernation API. It sends inbox and workspace change signals without including file or note content. Refresh and visible-only polling provide fallback. [WebSocket hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)

### Enable browser sign-in in a build

Register an OAuth client in Cloudflare with Authorization Code, token endpoint authentication `none` (PKCE S256), and redirect URI `aroga://cloudflare/callback`. Select the Cloudflare OAuth scopes `account-settings.read`, `workers-scripts.write`, and `workers-r2.write`, and verify consent and callback on both installed apps. A private OAuth client works for members of its Cloudflare account. Users from other accounts need a public OAuth client with Cloudflare domain verification completed. Set the public client ID in `AROGA_CLOUDFLARE_CLIENT_ID` before running the app build scripts. Do not provide a client secret. [Cloudflare OAuth registration](https://developers.cloudflare.com/fundamentals/oauth/create-an-oauth-client/)

## Manual deployment

1. In `cloud/`, run `npm ci` and `npm test` to use the local Cloudflare simulator.
2. Run `npx wrangler login` and finish OAuth in your browser.
3. Run `npx wrangler r2 bucket create aroga-inbox`. Leave public access disabled.
4. Run `npx wrangler deploy`, then `npx wrangler secret put INBOX_TOKEN`. Enter a random secret of at least 32 characters at the hidden prompt. The Worker rejects API access before the secret is configured.
5. In each installed app, open **Inbox → Settings → Connect** and enter the Worker HTTPS URL and the same token directly.

Adjust `RETENTION_DAYS`, `MAX_FILE_BYTES` or `STORAGE_CAP_BYTES` in `wrangler.toml` and redeploy to change these defaults. The cleanup trigger runs hourly. Do not set a second lifecycle rule on committed objects without coordinating the ledger. For local development, Wrangler reads secrets from an ignored `.dev.vars` file. Never put a real token in the Worker configuration or a test.
