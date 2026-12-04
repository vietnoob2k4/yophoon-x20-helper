#!/usr/bin/env bash
# Sourced by start.sh. Defining these functions does not install or change anything.
warp_find_cli() {
  local candidate
  for candidate in warp-cli warp-cli.exe \
    '/Applications/Cloudflare WARP.app/Contents/Resources/warp-cli' \
    '/c/Program Files/Cloudflare/Cloudflare WARP/warp-cli.exe'; do
    if command -v "$candidate" >/dev/null 2>&1; then
      command -v "$candidate"
      return 0
    fi
  done
  return 1
}

warp_as_root() {
  if [ "${EUID:-$(id -u)}" -eq 0 ]; then
    "$@"
  elif command -v sudo >/dev/null 2>&1; then
    sudo "$@"
  else
    echo '[WARN] Can quyen quan tri de cai WARP; khong tim thay sudo.' >&2
    return 1
  fi
}

warp_install_linux() (
  set -o pipefail
  local distro='' release='' version=''
  # shellcheck disable=SC1091
  . /etc/os-release || exit 1
  distro="${ID:-}"
  release="${UBUNTU_CODENAME:-${VERSION_CODENAME:-}}"
  version="${VERSION_ID:-}"
  if command -v apt-get >/dev/null 2>&1; then
    case "$distro:$release" in
      ubuntu:resolute|ubuntu:noble|ubuntu:jammy|debian:trixie|debian:bookworm) ;;
      *) echo "[WARN] Cloudflare chua duoc xac nhan ho tro ban Linux $distro $version. Xem https://pkg.cloudflareclient.com/"; exit 1 ;;
    esac
    warp_as_root apt-get update || exit 1
    warp_as_root apt-get install -y curl ca-certificates gnupg || exit 1
    local temp_dir
    temp_dir="$(mktemp -d)" || exit 1
    trap 'rm -rf "$temp_dir"' EXIT
    curl -fsSL https://pkg.cloudflareclient.com/pubkey.gpg -o "$temp_dir/key.asc" || exit 1
    gpg --batch --yes --dearmor --output "$temp_dir/key.gpg" "$temp_dir/key.asc" || exit 1
    warp_as_root install -m 0644 "$temp_dir/key.gpg" /usr/share/keyrings/cloudflare-warp-archive-keyring.gpg || exit 1
    printf 'deb [signed-by=/usr/share/keyrings/cloudflare-warp-archive-keyring.gpg] https://pkg.cloudflareclient.com/ %s main\n' "$release" > "$temp_dir/cloudflare-client.list" || exit 1
    warp_as_root install -m 0644 "$temp_dir/cloudflare-client.list" /etc/apt/sources.list.d/cloudflare-client.list || exit 1
    warp_as_root apt-get update || exit 1
    warp_as_root apt-get install -y cloudflare-warp || exit 1
  elif command -v dnf >/dev/null 2>&1; then
    case "$distro:$version" in
      fedora:43|fedora:44|rhel:9*|rhel:10*|centos:9*|centos:10*) ;;
      *) echo "[WARN] Ban Linux $distro $version chua nam trong danh sach WARP duoc ho tro."; exit 1 ;;
    esac
    warp_as_root dnf install -y curl ca-certificates || exit 1
    local temp_dir
    temp_dir="$(mktemp -d)" || exit 1
    trap 'rm -rf "$temp_dir"' EXIT
    curl -fsSL https://pkg.cloudflareclient.com/cloudflare-warp-ascii.repo -o "$temp_dir/cloudflare-warp.repo" || exit 1
    warp_as_root install -m 0644 "$temp_dir/cloudflare-warp.repo" /etc/yum.repos.d/cloudflare-warp.repo || exit 1
    warp_as_root dnf install -y cloudflare-warp || exit 1
  else
    echo '[WARN] Tu dong cai WARP ho tro APT/DNF. Xem https://pkg.cloudflareclient.com/'
    exit 1
  fi
)

warp_configure_fresh_install() {
  local cli="$1"
  echo '[INFO] Cai WARP thanh cong. Thiet lap Local proxy 127.0.0.1:40000...'
  if [ ! -t 0 ]; then
    echo '[WARN] Hay mo ung dung WARP de xac nhan dieu khoan lan dau, sau do bat Local proxy cong 40000.'
    return 0
  fi
  # Let Cloudflare show its own first-run terms. Never pass --accept-tos automatically.
  if ! "$cli" registration show >/dev/null 2>&1; then
    "$cli" registration new || {
      echo '[WARN] Chua hoan tat dang ky WARP. App van mo; co the hoan tat trong ung dung WARP sau.'
      return 0
    }
  fi
  "$cli" mode proxy && "$cli" proxy port 40000 && "$cli" connect || {
    echo '[WARN] Da cai WARP nhung chua bat duoc Local proxy. Kiem tra trong ung dung WARP.'
    return 0
  }
  echo '[INFO] Da yeu cau ket noi WARP Local proxy. Trong app, bam Kiem tra WARP truoc khi tai.'
}

ensure_warp() {
  local cli=''
  if cli="$(warp_find_cli)"; then
    echo "[INFO] Da co WARP: $cli (giu nguyen cau hinh hien co)."
    return 0
  fi
  echo '[INFO] Chua co WARP. Dang tu dong cai Cloudflare WARP...'
  case "$OS_TYPE" in
    linux)
      warp_install_linux || return 1
      ;;
    windows)
      if command -v winget.exe >/dev/null 2>&1; then
        # Keep license/source prompts interactive; do not accept agreements silently.
        winget.exe install --exact --id Cloudflare.Warp --source winget || return 1
      else
        echo '[WARN] Can winget de cai WARP. Tai ban chinh thuc: https://one.one.one.one/'
        return 1
      fi
      ;;
    macos)
      ensure_homebrew || return 1
      brew install --cask cloudflare-warp || return 1
      ;;
    wsl)
      echo '[WARN] WSL: hay cai WARP tren Windows host. Khong tu sua dinh tuyen WSL.'
      echo '       Chay launcher bang Git Bash tren Windows de tu dong cai WARP.'
      return 1
      ;;
    *) echo '[WARN] He dieu hanh nay chua ho tro tu dong cai WARP.'; return 1 ;;
  esac
  hash -r
  if ! cli="$(warp_find_cli)"; then
    echo '[WARN] Trinh cai dat da chay nhung chua tim thay warp-cli. Hay mo WARP/terminal lai de hoan tat.'
    return 1
  fi
  warp_configure_fresh_install "$cli"
}
