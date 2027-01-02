#!/usr/bin/env bash
# Run only from ai-connection-test on the owner's Mac. A previous read-only stop can be resumed.
# No production bindings, credential files, credential arguments or paid APIs.
set -euo pipefail
set +x
umask 077
export WRANGLER_SEND_METRICS=false
unset CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID CF_API_TOKEN CF_ACCOUNT_ID CLOUDFLARE_API_KEY CLOUDFLARE_EMAIL
cd -- "$(dirname -- "$0")"
NAME=tiny-ai-connection-test
ORIGIN=https://tiny-ai-connection-test.katharinemarrlivingword.workers.dev
W=./node_modules/.bin/wrangler
die(){ printf '\nStopped: %s\n' "$*" >&2; exit 1; }
[[ -t 0 ]] || die 'Run this directly in your own Terminal.'
[[ -x "$W" ]] || die 'Run npm ci first.'
command -v curl >/dev/null || die 'curl is required.'
printf 'This creates only a NEW, separate fictional-data test service.\n'
printf 'The live kathy-hq Worker and its data will not be modified.\n'
account_info=$("$W" whoami --json) || die 'Wrangler is not signed in; run npx wrangler login in your own browser.'
account_id=$(printf '%s' "$account_info" | node -e '
 const x=JSON.parse(require("fs").readFileSync(0,"utf8"));
 if(!x.loggedIn||x.accounts?.length!==1||!(/^[a-f0-9]{32}$/i.test(x.accounts[0].id)))process.exit(1);
 process.stdout.write(x.accounts[0].id);') || die 'Expected exactly one Cloudflare account. Stop and review your account selection.'
printf '%s' "$account_info" | node -e 'const x=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log("Cloudflare account: "+x.accounts[0].name);'
unset account_info
printf 'In dash.cloudflare.com, verify this is your account with the katharinemarrlivingword.workers.dev subdomain.\n'
printf 'Check Workers is on the Free plan, it has room for a new Worker, KV namespace and SQLite Durable Object, and no existing tiny-ai-connection-test Worker.\n'
read -r -p 'If all confirmed and you want to proceed without paid upgrades, type FREE: ' confirmation
[[ "$confirmation" == FREE ]] || die 'No resources created.'
# Only write an ignored, private LOCAL configuration, not the live app config.
node - "$account_id" <<'NODE'
const fs=require('fs');
const example=JSON.parse(fs.readFileSync('wrangler.example.jsonc','utf8'));
if(example.name!=='tiny-ai-connection-test'||example.main!=='worker.mjs'||example.kv_namespaces.length!==1||example.kv_namespaces[0].binding!=='OAUTH_KV'||example.durable_objects.bindings.length!==1||example.durable_objects.bindings[0].name!=='SAMPLE_STATE')process.exit(1);
example.account_id=process.argv[2]; 
example.kv_namespaces=[];
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
if(fs.existsSync('wrangler.jsonc')){
  if(fs.lstatSync('wrangler.jsonc').isSymbolicLink()||JSON.stringify(canonical(JSON.parse(fs.readFileSync('wrangler.jsonc','utf8'))))!==JSON.stringify(canonical(example)))throw Error('Existing configuration is not the unchanged, empty test configuration; stop for review.');
}else fs.writeFileSync('wrangler.jsonc',JSON.stringify(example,null,2)+'\n',{flag:'wx',mode:0o600});
NODE
# This reads only the known live Worker's metadata; it never writes to it.
# The separate create-only API checks name collisions atomically.
if ! "$W" auth token --json | node check-workers.mjs "$account_id" account; then
 die 'Could not verify the intended account. No remote resources changed.'
fi
read -r -p 'Paste your GitHub OAuth Client ID: ' client_id
read -r -s -p 'Paste your GitHub OAuth Client Secret (it will not appear): ' client_secret
printf '\n'
[[ "$client_id" =~ ^[A-Za-z0-9_-]{11,128}$ && "$client_secret" =~ ^[A-Za-z0-9_-]{21,200}$ ]] || die 'These values did not look like GitHub OAuth credentials. No remote resources changed.'
may_be_enabled=0
reservation_attempted=0
cleanup(){
 local result=$?
 if [[ "$result" -ne 0 && "$may_be_enabled" -eq 1 ]]; then
  printf 'The verification failed; disabling the isolated test again.\n'
  if ! printf 'false' | "$W" secret put TINY_TEST_ENABLED --name "$NAME" --config wrangler.jsonc >/dev/null 2>&1; then
    printf 'IMPORTANT: Disable TINY_TEST_ENABLED on the test Worker in Cloudflare before continuing.\n' >&2
  fi
 fi
 if [[ "$result" -ne 0 && "$reservation_attempted" -eq 1 ]]; then
  printf 'The separate test Worker may now exist. Do not rerun this setup until Nova has reviewed the result. No production Worker was targeted.\n' >&2
 fi
 unset client_id client_secret
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# The create-only call rejects duplicate names, even if a listing is incomplete.
# Reserve first; no KV, code or secrets are changed when the name is taken.
reservation_attempted=1
reservation_id=$("$W" auth token --json | node check-workers.mjs "$account_id" reserve) || die 'The new test Worker could not be reserved safely.'
printf 'Created a new, disabled test Worker.\n'
# Unique, new namespace; never select or bind an existing namespace.
namespace="tiny-ai-test-oauth-$(node -e 'process.stdout.write(require("crypto").randomBytes(8).toString("hex"))')"
"$W" kv namespace create "$namespace" --binding OAUTH_KV --update-config --config wrangler.jsonc
node - "$account_id" <<'NODE'
const fs=require('fs');const actual=JSON.parse(fs.readFileSync('wrangler.jsonc','utf8'));
const expected=JSON.parse(fs.readFileSync('wrangler.example.jsonc','utf8'));
if(actual.account_id!==process.argv[2]||actual.kv_namespaces.length!==1||actual.kv_namespaces[0].binding!=='OAUTH_KV'||!(/^[a-f0-9]{32}$/i.test(actual.kv_namespaces[0].id)))throw Error('Incorrect new namespace binding');
expected.account_id=process.argv[2];expected.kv_namespaces=actual.kv_namespaces;
// Compare the entire config after sorting object keys, not only the names.
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
if(JSON.stringify(canonical(actual))!==JSON.stringify(canonical(expected)))throw Error('Unexpected config change');
NODE
"$W" deploy --dry-run --name "$NAME" --config wrangler.jsonc
# Recheck the exact reserved Worker by name immediately before deploying.
if ! "$W" auth token --json | node check-workers.mjs "$account_id" verify "$reservation_id"; then
 die 'Could not reverify the new Worker reservation. No deployment attempted.'
fi
deployment=$("$W" deploy --name "$NAME" --config wrangler.jsonc) || die 'Disabled test deployment did not complete.'
printf '%s\n' "$deployment"
[[ "$deployment" == *"$ORIGIN"* ]] || die 'Unexpected Worker URL. No secrets configured.'
unset deployment
# Disabled worker must be reachable and refuse requests before enabling it.
disabled=0
for attempt in 1 2 3 4 5; do
 if message=$(curl -fsS --max-time 10 "$ORIGIN/mcp" 2>/dev/null); then
  die 'Test did not refuse unauthorised traffic while disabled.'
 fi
 message=$(curl -sS --max-time 10 "$ORIGIN/mcp" 2>/dev/null || true)
 if [[ "$message" == 'Tiny sample connection is not enabled.' ]]; then disabled=1;break;fi
 sleep 2
done
[[ "$disabled" -eq 1 ]] || die 'Could not verify the disabled test endpoint. No secrets configured.'
# Credentials flow directly through stdin into Wrangler; none are logged, saved
# to a file, included in a command-line argument, or sent to the chat.
may_be_enabled=1
if ! printf '%s\n%s\n' "$client_id" "$client_secret" | node -e '
 const [id,secret]=require("fs").readFileSync(0,"utf8").split("\n");
 process.stdout.write(JSON.stringify({GITHUB_OWNER_ID:"362337726",GITHUB_CLIENT_ID:id,GITHUB_CLIENT_SECRET:secret,AUTH_EPOCH:require("crypto").randomBytes(32).toString("hex"),TINY_TEST_ENABLED:"true"}));
' | "$W" secret bulk --name "$NAME" --config wrangler.jsonc >/dev/null 2>&1; then
 die 'Could not configure the private test secrets.'
fi
unset client_id client_secret
verified=0
for attempt in 1 2 3 4 5; do
 if curl -fsS --max-time 10 "$ORIGIN/.well-known/oauth-protected-resource/mcp" 2>/dev/null | node -e '
  const m=JSON.parse(require("fs").readFileSync(0,"utf8"));
  if(m.resource!=="https://tiny-ai-connection-test.katharinemarrlivingword.workers.dev/mcp")process.exit(1);
 ' 2>/dev/null; then verified=1;break;fi
 sleep 2
done
[[ "$verified" -eq 1 ]] || die 'Could not verify the private connection metadata.'
status=$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' -X POST "$ORIGIN/mcp" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}')
[[ "$status" == 401 ]] || die 'The unauthenticated request did not receive the expected refusal.'
may_be_enabled=0
printf '\nSUCCESS: Isolated sample service is available. Unauthenticated request rejected.\nMCP URL: %s/mcp\n' "$ORIGIN"
printf 'Next: create a private draft custom app in ChatGPT using OAuth; keep read-only for the first test.\n'
