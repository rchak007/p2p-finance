#!/usr/bin/env bash
# Starts the testnet stack on the Pi: credential issuer, credit agency, verifier, website.
# Logs in logs/. Stop with scripts/dev-down.sh. HOST is the address browsers use to reach the Pi.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
HOST="${HOST:-100.77.66.80}"
mkdir -p logs run
start() { # name, dir, command...
    local name=$1 dir=$2; shift 2
    if [ -f "run/$name.pid" ] && kill -0 "$(cat "run/$name.pid")" 2>/dev/null; then echo "$name already running"; return; fi
    # exec, so the recorded pid is the service itself and dev-down.sh stops the right process.
    (cd "$ROOT/$dir" && exec nohup "$@" > "$ROOT/logs/$name.log" 2>&1) &
    echo $! > "$ROOT/run/$name.pid"
    echo "started $name"
}
start issuer . vendor/concordium-web3id/target/release/web3id-issuer \
    --node https://grpc.testnet.concordium.com:20000 --registry "<13227,0>" \
    --wallet keys/agency1.wallet.json --issuer-key keys/agency1-issuer.json \
    --network testnet --listen-address 127.0.0.1:8090
start facilitator services/agency node src/facilitator-main.ts
sleep 2
start agency services/agency node src/main.ts
start verifier services/verifier node src/main.ts
start web web env VITE_VERIFIER_URL="http://$HOST:8787" VITE_AGENCY_URL="http://$HOST:8788" npx vite --host
