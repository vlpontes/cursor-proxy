#!/usr/bin/env bash
# Desativa suspensão/hibernação no systemd-logind (requer root).
# Execute: sudo bash scripts/install-no-sleep-system.sh

set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Execute com sudo: sudo bash $0" >&2
  exit 1
fi

CONF_DIR="/etc/systemd/logind.conf.d"
CONF_FILE="$CONF_DIR/99-no-sleep.conf"

mkdir -p "$CONF_DIR"
cat > "$CONF_FILE" <<'EOF'
[Login]
# Não suspender/hibernar por tecla, tampa ou inatividade do logind
HandleSuspendKey=ignore
HandleHibernateKey=ignore
HandleLidSwitch=ignore
HandleLidSwitchExternalPower=ignore
HandleLidSwitchDocked=ignore
IdleAction=ignore
IdleActionUSec=0
EOF

systemctl restart systemd-logind.service

# Impede suspensão/hibernação via systemd (útil se algo ignorar o GNOME)
for unit in sleep.target suspend.target hibernate.target hybrid-sleep.target suspend-then-hibernate.target; do
  systemctl mask "$unit" 2>/dev/null || true
done

echo "Configurado: $CONF_FILE"
echo "Targets de sleep/suspend/hibernate mascarados."
echo "Reinicie a sessão GNOME se a tampa do notebook ainda suspender."
