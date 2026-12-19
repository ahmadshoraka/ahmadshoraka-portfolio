#!/usr/bin/env bash
# Non-interactive Xray VLESS + Reality with multiple personal/family clients.
# Listens on TCP 443 (WireGuard can keep UDP 51820/443).
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run as root" >&2
  exit 1
fi

PORT="${XRAY_PORT:-443}"
DEST="${XRAY_DEST:-www.microsoft.com:443}"
SNI="${XRAY_SNI:-www.microsoft.com}"
XRAY_DIR="/usr/local/etc/xray"
CONF="${XRAY_DIR}/config.json"
SHARE_DIR="/root/xray-share"
# Names for separate client UUIDs (same server IP, different configs)
CLIENT_NAMES=(ahmad family1 family2 family3)

echo "==> Public IP..."
SERVER_IP="$(curl -4 -fsS --max-time 8 https://ifconfig.me || true)"
[[ -z "${SERVER_IP}" ]] && SERVER_IP="$(curl -4 -fsS --max-time 8 https://api.ipify.org || true)"
[[ -z "${SERVER_IP}" ]] && SERVER_IP="46.249.103.98"
echo "    ${SERVER_IP}"

echo "==> Install Xray..."
if ! command -v xray >/dev/null 2>&1; then
  curl -fsSL https://github.com/XTLS/Xray-install/raw/main/install-release.sh -o /tmp/xray-install.sh
  bash /tmp/xray-install.sh install
else
  echo "    already installed: $(xray version | head -n1)"
fi
command -v xray >/dev/null 2>&1 || { echo "xray missing" >&2; exit 1; }

mkdir -p "${XRAY_DIR}" "${SHARE_DIR}"
rm -f "${SHARE_DIR}"/*.txt "${SHARE_DIR}"/*.png 2>/dev/null || true

echo "==> Reality keys..."
mapfile -t KEY_LINES < <(xray x25519)
PRIVATE_KEY="$(printf '%s\n' "${KEY_LINES[@]}" | awk -F': ' '/[Pp]rivate/{print $2; exit}')"
PUBLIC_KEY="$(printf '%s\n' "${KEY_LINES[@]}" | awk -F': ' '/[Pp]ublic/{print $2; exit}')"
SHORT_ID="$(openssl rand -hex 8)"
[[ -n "${PRIVATE_KEY}" && -n "${PUBLIC_KEY}" && -n "${SHORT_ID}" ]] || { echo "keygen failed"; exit 1; }

declare -A UUIDS
CLIENTS_JSON=""
for name in "${CLIENT_NAMES[@]}"; do
  UUIDS["$name"]="$(xray uuid)"
  if [[ -n "${CLIENTS_JSON}" ]]; then
    CLIENTS_JSON+=","
  fi
  CLIENTS_JSON+=$(printf '\n          {"id":"%s","flow":"xtls-rprx-vision","email":"%s"}' "${UUIDS[$name]}" "$name")
done

echo "==> Writing config..."
cat > "${CONF}" <<EOF
{
  "log": { "loglevel": "warning" },
  "inbounds": [
    {
      "listen": "0.0.0.0",
      "port": ${PORT},
      "protocol": "vless",
      "settings": {
        "clients": [${CLIENTS_JSON}
        ],
        "decryption": "none"
      },
      "streamSettings": {
        "network": "tcp",
        "security": "reality",
        "realitySettings": {
          "show": false,
          "dest": "${DEST}",
          "xver": 0,
          "serverNames": ["${SNI}"],
          "privateKey": "${PRIVATE_KEY}",
          "shortIds": ["${SHORT_ID}"]
        }
      },
      "sniffing": {
        "enabled": true,
        "destOverride": ["http", "tls", "quic"]
      }
    }
  ],
  "outbounds": [
    { "protocol": "freedom", "tag": "direct" },
    { "protocol": "blackhole", "tag": "block" }
  ]
}
EOF

systemctl enable xray >/dev/null 2>&1 || true
systemctl restart xray
sleep 1
systemctl is-active xray

if command -v ufw >/dev/null 2>&1; then
  if ufw status 2>/dev/null | grep -qi 'Status: active'; then
    ufw allow "${PORT}/tcp" comment 'xray-vless-reality' || true
  fi
fi

ALL_OUT="${SHARE_DIR}/ALL-CLIENTS.txt"
{
  echo "Xray VLESS + Reality — server ${SERVER_IP}:${PORT} (TCP)"
  echo "SNI: ${SNI}"
  echo "Public key (pbk): ${PUBLIC_KEY}"
  echo "Short ID (sid): ${SHORT_ID}"
  echo "Fingerprint: chrome"
  echo "Flow: xtls-rprx-vision"
  echo
  echo "Same IP for everyone. Each person gets a different UUID/link below."
  echo "============================================================"
} > "${ALL_OUT}"

for name in "${CLIENT_NAMES[@]}"; do
  uuid="${UUIDS[$name]}"
  link="vless://${uuid}@${SERVER_IP}:${PORT}?encryption=none&flow=xtls-rprx-vision&security=reality&sni=${SNI}&fp=chrome&pbk=${PUBLIC_KEY}&sid=${SHORT_ID}&type=tcp&headerType=none#${name}"
  {
    echo "Client: ${name}"
    echo "UUID: ${uuid}"
    echo "Link:"
    echo "${link}"
    echo "------------------------------------------------------------"
  } >> "${ALL_OUT}"
  printf '%s\n' "${link}" > "${SHARE_DIR}/${name}.txt"
  if command -v qrencode >/dev/null 2>&1; then
    qrencode -o "${SHARE_DIR}/${name}-qr.png" "${link}" || true
  fi
done

cp -f "${ALL_OUT}" /root/vless-client.txt

echo
echo "==================== DONE ===================="
cat "${ALL_OUT}"
echo
echo "systemctl: $(systemctl is-active xray)"
ss -lntp | grep ":${PORT} " || echo "WARNING: not listening on ${PORT}"
echo "ufw:"; ufw status | grep -E "443|Status" || true
echo "=============================================="
