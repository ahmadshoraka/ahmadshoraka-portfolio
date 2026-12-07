#!/usr/bin/env bash
# Non-interactive Xray VLESS + Reality installer for personal use.
# Safe to re-run: regenerates client UUID/keys and rewrites config.
# Coexists with WireGuard on UDP/443 (this listens on TCP/443).
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run as root: sudo bash $0" >&2
  exit 1
fi

PORT="${XRAY_PORT:-443}"
DEST="${XRAY_DEST:-www.microsoft.com:443}"
SNI="${XRAY_SNI:-www.microsoft.com}"
XRAY_DIR="/usr/local/etc/xray"
CONF="${XRAY_DIR}/config.json"
CLIENT_OUT="/root/vless-client.txt"
SHARE_DIR="/root/xray-share"

echo "==> Detecting public IP..."
SERVER_IP="$(curl -4 -fsS --max-time 8 https://ifconfig.me || true)"
if [[ -z "${SERVER_IP}" ]]; then
  SERVER_IP="$(curl -4 -fsS --max-time 8 https://api.ipify.org || true)"
fi
if [[ -z "${SERVER_IP}" ]]; then
  SERVER_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src"){print $(i+1); exit}}' || true)"
fi
if [[ -z "${SERVER_IP}" ]]; then
  echo "Could not detect public IP. Set SERVER_IP=x.x.x.x and re-run." >&2
  exit 1
fi
echo "    Public IP: ${SERVER_IP}"

echo "==> Installing Xray-core (official installer)..."
if ! command -v xray >/dev/null 2>&1; then
  curl -fsSL https://github.com/XTLS/Xray-install/raw/main/install-release.sh -o /tmp/xray-install.sh
  bash /tmp/xray-install.sh install
else
  echo "    xray already present: $(xray version | head -n1)"
fi

command -v xray >/dev/null 2>&1 || {
  echo "xray binary missing after install" >&2
  exit 1
}

mkdir -p "${XRAY_DIR}" "${SHARE_DIR}"

echo "==> Generating UUID and Reality keys..."
UUID="$(xray uuid)"
# xray x25519 prints: Private key: ... / Public key: ...
mapfile -t KEY_LINES < <(xray x25519)
PRIVATE_KEY="$(printf '%s\n' "${KEY_LINES[@]}" | awk -F': ' '/[Pp]rivate/{print $2; exit}')"
PUBLIC_KEY="$(printf '%s\n' "${KEY_LINES[@]}" | awk -F': ' '/[Pp]ublic/{print $2; exit}')"
SHORT_ID="$(openssl rand -hex 8)"

if [[ -z "${UUID}" || -z "${PRIVATE_KEY}" || -z "${PUBLIC_KEY}" || -z "${SHORT_ID}" ]]; then
  echo "Failed to generate UUID/keys" >&2
  printf '%s\n' "${KEY_LINES[@]}" >&2
  exit 1
fi

echo "==> Writing ${CONF}..."
cat > "${CONF}" <<EOF
{
  "log": {
    "loglevel": "warning"
  },
  "inbounds": [
    {
      "listen": "0.0.0.0",
      "port": ${PORT},
      "protocol": "vless",
      "settings": {
        "clients": [
          {
            "id": "${UUID}",
            "flow": "xtls-rprx-vision"
          }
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
          "serverNames": [
            "${SNI}"
          ],
          "privateKey": "${PRIVATE_KEY}",
          "shortIds": [
            "${SHORT_ID}"
          ]
        }
      },
      "sniffing": {
        "enabled": true,
        "destOverride": [
          "http",
          "tls",
          "quic"
        ]
      }
    }
  ],
  "outbounds": [
    {
      "protocol": "freedom",
      "tag": "direct"
    },
    {
      "protocol": "blackhole",
      "tag": "block"
    }
  ]
}
EOF

echo "==> Enabling and restarting xray..."
systemctl enable xray >/dev/null 2>&1 || true
systemctl restart xray
sleep 1
systemctl --no-pager --full status xray | sed -n '1,15p'

if command -v ufw >/dev/null 2>&1; then
  if ufw status 2>/dev/null | grep -qi 'Status: active'; then
    echo "==> Opening TCP ${PORT} in ufw..."
    ufw allow "${PORT}/tcp" comment 'xray-vless-reality' || true
  fi
fi

# vless share link for v2rayNG / Hiddify / Streisand
# encoding: remark URL-encoded
REMARK="parspack-xray"
VLESS_LINK="vless://${UUID}@${SERVER_IP}:${PORT}?encryption=none&flow=xtls-rprx-vision&security=reality&sni=${SNI}&fp=chrome&pbk=${PUBLIC_KEY}&sid=${SHORT_ID}&type=tcp&headerType=none#${REMARK}"

cat > "${CLIENT_OUT}" <<EOF
Xray VLESS + Reality (personal)
Server: ${SERVER_IP}
Port: ${PORT} (TCP) — WireGuard can keep using UDP ${PORT}
UUID: ${UUID}
Flow: xtls-rprx-vision
Security: reality
SNI / serverName: ${SNI}
Public key (pbk): ${PUBLIC_KEY}
Short ID (sid): ${SHORT_ID}
Fingerprint: chrome

Import this link in v2rayNG / Hiddify / Streisand:

${VLESS_LINK}
EOF

cp -f "${CLIENT_OUT}" "${SHARE_DIR}/vless-client.txt"
printf '%s\n' "${VLESS_LINK}" > "${SHARE_DIR}/link.txt"

# QR if qrencode exists (from WireGuard setup)
if command -v qrencode >/dev/null 2>&1; then
  qrencode -t ANSIUTF8 -o "${SHARE_DIR}/qr-ansi.txt" "${VLESS_LINK}" || true
  qrencode -o "${SHARE_DIR}/qr.png" "${VLESS_LINK}" || true
fi

echo
echo "==================== DONE ===================="
echo "Client details: ${CLIENT_OUT}"
echo
cat "${CLIENT_OUT}"
echo
echo "To download from your phone (temporary):"
echo "  cd ${SHARE_DIR} && python3 -m http.server 8089"
echo "  then open: http://${SERVER_IP}:8089/vless-client.txt"
echo "=============================================="

# Basic listen check
if ss -lntp 2>/dev/null | grep -q ":${PORT} "; then
  echo "OK: something is listening on TCP ${PORT}"
  ss -lntp | grep ":${PORT} " || true
else
  echo "WARNING: nothing listening on TCP ${PORT} yet — check: journalctl -u xray -n 50 --no-pager" >&2
fi
