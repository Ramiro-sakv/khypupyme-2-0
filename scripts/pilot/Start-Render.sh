#!/usr/bin/env bash
set -euo pipefail

if [[ ${Pilot__UsePrivateDatabase:-false} != true ]]; then
    exec dotnet KhypuPyme.Api.dll "$@"
fi

# Solo se permite reenviar a la IPv4 privada de la laptop en Tailscale.
if [[ ! ${Pilot__DatabasePeer:-} =~ ^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.([0-9]{1,3})\.([0-9]{1,3})$ ]] ||
    (( 10#${BASH_REMATCH[2]:-999} > 255 || 10#${BASH_REMATCH[3]:-999} > 255 )); then
    echo "Pilot__DatabasePeer debe ser la dirección IPv4 privada del equipo PostgreSQL." >&2
    exit 1
fi
: "${Pilot__TailscaleAuthKey:?Configura la clave de registro privada del piloto.}"

umask 077
directorio=$(mktemp -d)
printf '%s' "$Pilot__TailscaleAuthKey" > "$directorio/clave"
unset Pilot__TailscaleAuthKey

procesos=()
cerrar() {
    if (( ${#procesos[@]} )); then
        kill -TERM "${procesos[@]}" 2>/dev/null || true
        wait "${procesos[@]}" 2>/dev/null || true
    fi
    rm -f -- "$directorio/clave" "$directorio/tailscale.sock"
    rmdir -- "$directorio"
}
trap cerrar EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

/usr/local/bin/tailscaled --tun=userspace-networking --state=mem: \
    --socket="$directorio/tailscale.sock" --socks5-server=127.0.0.1:1055 &
procesos+=("$!")
for intento in {1..40}; do
    [[ -S "$directorio/tailscale.sock" ]] && break
    kill -0 "${procesos[0]}"
    sleep 0.25
done
[[ -S "$directorio/tailscale.sock" ]] || { echo "No inició la red privada del piloto." >&2; exit 1; }
/usr/local/bin/tailscale --socket="$directorio/tailscale.sock" up \
    --auth-key="file:$directorio/clave" --hostname=khypupyme-render \
    --accept-dns=false --accept-routes=false --timeout=30s
rm -f -- "$directorio/clave"

# Raw TCP. Npgsql negotiates and verifies its own TLS through this loopback bridge.
ncat --listen 127.0.0.1 15432 --keep-open --max-conns 24 \
    --sh-exec 'exec ncat --wait 5s --proxy 127.0.0.1:1055 --proxy-type socks5 "$Pilot__DatabasePeer" 15432' &
procesos+=("$!")
dotnet KhypuPyme.Api.dll "$@" &
procesos+=("$!")

wait -n
