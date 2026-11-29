#!/usr/bin/env bash
# One-time setup of a fresh Oracle Cloud Ubuntu VM: Docker, firewall, swap.
# Run on the server:  bash deploy/oracle/setup-server.sh
set -euo pipefail

echo "==> Installing Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "$USER"

echo "==> Opening ports 80 and 443 in the VM's own firewall"
# Oracle's Ubuntu images ship iptables rules that block everything except SSH,
# in addition to the Security List in the Oracle console. Both must allow 80/443.
for port in 80 443; do
  if ! sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null; then
    sudo iptables -I INPUT 5 -p tcp --dport "$port" -j ACCEPT
  fi
done
if ! sudo iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null; then
  sudo iptables -I INPUT 5 -p udp --dport 443 -j ACCEPT
fi
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y iptables-persistent >/dev/null 2>&1 || true
sudo netfilter-persistent save || true

echo "==> Adding 4 GB swap (the 1 GB Micro server needs it to run all services)"
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 4G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo
echo "Done. Log out and back in (so 'docker' works without sudo), then:"
echo "  cd $(cd "$(dirname "$0")" && pwd)"
echo "  ./make-env.sh && nano .env"
echo "  ./deploy.sh"
