#!/usr/bin/env bash
set -euo pipefail

# Resolve root directory (works with spaces and symlinks)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$SCRIPT_DIR/yophoon-x20-converter"

# WARP installer is kept separate for safe isolated checks.
source "$SCRIPT_DIR/scripts/warp-setup.sh"

if [ ! -d "$APP_DIR" ]; then
  echo "[ERROR] Khong tim thay thu muc du an: $APP_DIR"
  exit 1
fi

# Detect OS: windows | macos | wsl | linux
UNAME_S="$(uname -s 2>/dev/null || echo unknown)"
OS_TYPE="linux"
case "$UNAME_S" in
  Darwin*)
    OS_TYPE="macos"
    ;;
  MINGW*|MSYS*|CYGWIN*)
    OS_TYPE="windows"
    ;;
  Linux*)
    if grep -qiE "(microsoft|wsl)" /proc/version 2>/dev/null; then
      OS_TYPE="wsl"
    else
      OS_TYPE="linux"
    fi
    ;;
  *)
    OS_TYPE="unknown"
    ;;
esac

echo "=== Yophoon X20 Toolkit Launcher ==="
echo "He dieu hanh phat hien: $OS_TYPE ($UNAME_S)"

add_to_path() {
  local dir="$1"
  if [ -n "$dir" ] && [ -d "$dir" ] && [[ ":$PATH:" != *":$dir:"* ]]; then
    export PATH="$dir:$PATH"
  fi
}

is_tool_working() {
  local bin="$1"
  local flag="${2:---version}"
  command -v "$bin" >/dev/null 2>&1 && "$bin" "$flag" >/dev/null 2>&1
}

find_winget_exe_dir() {
  local packages_dir="$1"
  local exe_name="$2"
  local found
  found="$(find "$packages_dir" -maxdepth 4 -type f -iname "$exe_name" 2>/dev/null | head -n 1 || true)"
  if [ -n "$found" ]; then
    dirname "$found"
  fi
}

refresh_windows_paths() {
  local local_app=""
  local roaming_app=""
  if [ -n "${LOCALAPPDATA:-}" ]; then
    if command -v cygpath >/dev/null 2>&1; then
      local_app="$(cygpath -u "$LOCALAPPDATA")"
    else
      local_app="$LOCALAPPDATA"
    fi
  fi
  if [ -n "${APPDATA:-}" ]; then
    if command -v cygpath >/dev/null 2>&1; then
      roaming_app="$(cygpath -u "$APPDATA")"
    else
      roaming_app="$APPDATA"
    fi
  fi

  add_to_path "/c/Program Files/nodejs"
  add_to_path "/c/ffmpeg/bin"
  add_to_path "${HOME:-}/.local/bin"
  if [ -n "$local_app" ]; then
    add_to_path "$local_app/Programs/nodejs"
    add_to_path "$local_app/Microsoft/WinGet/Links"
    add_to_path "$local_app/Python/bin"
    if [ -d "$local_app/Microsoft/WinGet/Packages" ]; then
      if ! is_tool_working ffmpeg -version; then
        add_to_path "$(find_winget_exe_dir "$local_app/Microsoft/WinGet/Packages" "ffmpeg.exe")"
      fi
      if ! is_tool_working yt-dlp --version; then
        add_to_path "$(find_winget_exe_dir "$local_app/Microsoft/WinGet/Packages" "yt-dlp.exe")"
      fi
      if ! is_tool_working rclone version; then
        add_to_path "$(find_winget_exe_dir "$local_app/Microsoft/WinGet/Packages" "rclone.exe")"
      fi
    fi
  fi

  # Prepend a working Python Scripts directory containing gallery-dl.exe (overrides broken stale stubs)
  if ! is_tool_working gallery-dl --version; then
    local candidate
    for candidate in \
      "$local_app"/Python/pythoncore-*/Scripts/gallery-dl.exe \
      "$local_app"/Programs/Python/Python*/Scripts/gallery-dl.exe \
      "$roaming_app"/Python/Python*/Scripts/gallery-dl.exe; do
      if [ -f "$candidate" ] && "$candidate" --version >/dev/null 2>&1; then
        add_to_path "$(dirname "$candidate")"
        break
      fi
    done
  fi
}

ensure_homebrew() {
  if command -v brew >/dev/null 2>&1; then
    return 0
  fi
  # Check standard Homebrew locations before installing
  if [ -x "/opt/homebrew/bin/brew" ]; then
    eval "$(/opt/homebrew/bin/brew shellenv)"
    return 0
  elif [ -x "/usr/local/bin/brew" ]; then
    eval "$(/usr/local/bin/brew shellenv)"
    return 0
  fi

  echo "[INFO] Chua co Homebrew. Dang tu dong cai dat Homebrew..."
  NONINTERACTIVE=1 /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  if [ -x "/opt/homebrew/bin/brew" ]; then
    eval "$(/opt/homebrew/bin/brew shellenv)"
  elif [ -x "/usr/local/bin/brew" ]; then
    eval "$(/usr/local/bin/brew shellenv)"
  fi
}

install_node() {
  echo "[INFO] Dang tu dong cai dat Node.js (>= 18)..."
  case "$OS_TYPE" in
    windows)
      if command -v winget.exe >/dev/null 2>&1; then
        winget.exe install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
      elif command -v choco >/dev/null 2>&1; then
        choco install nodejs-lts -y
      elif command -v scoop >/dev/null 2>&1; then
        scoop install nodejs-lts
      else
        echo "[ERROR] Khong tim thay winget, choco hoac scoop de tu dong cai Node.js."
        echo "        Vui long tai tai: https://nodejs.org/"
        exit 1
      fi
      refresh_windows_paths
      ;;
    macos)
      ensure_homebrew
      if brew list node >/dev/null 2>&1; then
        brew upgrade node || true
      else
        brew install node
      fi
      ;;
    linux|wsl)
      if command -v apt-get >/dev/null 2>&1; then
        sudo apt-get update
        sudo apt-get install -y curl ca-certificates gnupg
        curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash -
        sudo apt-get install -y nodejs
      elif command -v dnf >/dev/null 2>&1; then
        sudo dnf install -y nodejs npm
      elif command -v pacman >/dev/null 2>&1; then
        sudo pacman -Sy --noconfirm nodejs npm
      else
        echo "[ERROR] Khong ho tro trinh quan ly goi tren he dieu hanh nay. Hay cai Node.js >= 18 thu cong."
        exit 1
      fi
      ;;
    *)
      echo "[ERROR] He dieu hanh khong duoc ho tro tu dong cai dat."
      exit 1
      ;;
  esac
}

install_ffmpeg() {
  echo "[INFO] Dang tu dong cai dat FFmpeg & FFprobe..."
  case "$OS_TYPE" in
    windows)
      if command -v winget.exe >/dev/null 2>&1; then
        winget.exe install -e --id Gyan.FFmpeg --accept-package-agreements --accept-source-agreements
      elif command -v choco >/dev/null 2>&1; then
        choco install ffmpeg -y
      elif command -v scoop >/dev/null 2>&1; then
        scoop install ffmpeg
      else
        echo "[WARN] Khong tim thay winget, choco hoac scoop de tu dong cai FFmpeg."
        echo "       Tab Manga & PDF van hoat dong binh thuong."
        return 0
      fi
      refresh_windows_paths
      ;;
    macos)
      ensure_homebrew
      brew install ffmpeg
      ;;
    linux|wsl)
      if command -v apt-get >/dev/null 2>&1; then
        sudo apt-get update
        sudo apt-get install -y ffmpeg
      elif command -v dnf >/dev/null 2>&1; then
        sudo dnf install -y ffmpeg
      elif command -v pacman >/dev/null 2>&1; then
        sudo pacman -Sy --noconfirm ffmpeg
      else
        echo "[WARN] Khong the tu dong cai FFmpeg. Hay cai thu cong neu dung tab Video."
      fi
      ;;
    *)
      echo "[WARN] Khong the tu dong cai FFmpeg tren he dieu hanh nay."
      ;;
  esac
}

install_social_tools() {
  echo "[INFO] Dang kiem tra / cai dat yt-dlp va gallery-dl (cho tab Tai IG / FB / X)..."
  case "$OS_TYPE" in
    windows)
      if ! is_tool_working yt-dlp --version; then
        if command -v winget.exe >/dev/null 2>&1; then
          winget.exe install -e --id yt-dlp.yt-dlp --accept-package-agreements --accept-source-agreements || true
        elif is_tool_working pip --version; then
          pip install --user -U yt-dlp || true
        fi
      fi
      refresh_windows_paths
      if ! is_tool_working gallery-dl --version; then
        if is_tool_working python --version; then
          python -m pip install -U gallery-dl || python -m pip install --user -U gallery-dl || true
        elif is_tool_working pip --version; then
          pip install -U gallery-dl || pip install --user -U gallery-dl || true
        fi
      fi
      refresh_windows_paths
      ;;
    macos)
      ensure_homebrew
      if ! command -v yt-dlp >/dev/null 2>&1; then
        brew install yt-dlp || true
      fi
      if ! command -v gallery-dl >/dev/null 2>&1; then
        brew install gallery-dl || true
      fi
      ;;
    linux|wsl)
      if [ -d "${HOME:-}/.local/bin" ] && [[ ":$PATH:" != *":${HOME:-}/.local/bin:"* ]]; then
        export PATH="${HOME:-}/.local/bin:$PATH"
      fi
      if ! command -v yt-dlp >/dev/null 2>&1 || ! command -v gallery-dl >/dev/null 2>&1; then
        if command -v pipx >/dev/null 2>&1; then
          command -v yt-dlp >/dev/null 2>&1 || pipx install yt-dlp || true
          command -v gallery-dl >/dev/null 2>&1 || pipx install gallery-dl || true
        elif command -v apt-get >/dev/null 2>&1; then
          sudo apt-get update
          sudo apt-get install -y pipx python3-pip || true
          if command -v pipx >/dev/null 2>&1; then
            command -v yt-dlp >/dev/null 2>&1 || pipx install yt-dlp || true
            command -v gallery-dl >/dev/null 2>&1 || pipx install gallery-dl || true
          else
            command -v yt-dlp >/dev/null 2>&1 || python3 -m pip install --user --break-system-packages -U yt-dlp || true
            command -v gallery-dl >/dev/null 2>&1 || python3 -m pip install --user --break-system-packages -U gallery-dl || true
          fi
        fi
      fi
      ;;
    *)
      ;;
  esac
}

install_rclone() {
  echo "[INFO] Dang tu dong cai dat rclone (cho chuc nang dong bo Google Drive)..."
  case "$OS_TYPE" in
    windows)
      if command -v winget.exe >/dev/null 2>&1; then
        winget.exe install -e --id Rclone.Rclone --accept-package-agreements --accept-source-agreements || true
      elif command -v choco >/dev/null 2>&1; then
        choco install rclone -y || true
      elif command -v scoop >/dev/null 2>&1; then
        scoop install rclone || true
      fi
      refresh_windows_paths
      ;;
    macos)
      ensure_homebrew
      brew install rclone || true
      ;;
    linux|wsl)
      if command -v apt-get >/dev/null 2>&1; then
        sudo apt-get update
        sudo apt-get install -y rclone || true
      elif command -v dnf >/dev/null 2>&1; then
        sudo dnf install -y rclone || true
      elif command -v pacman >/dev/null 2>&1; then
        sudo pacman -Sy --noconfirm rclone || true
      fi
      ;;
    *)
      ;;
  esac
}

if [ "$OS_TYPE" = "windows" ]; then
  refresh_windows_paths
fi

# 1. Check & auto-install Node.js >= 18
NEED_NODE=0
if ! command -v node >/dev/null 2>&1; then
  NEED_NODE=1
else
  NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
  if [ "$NODE_MAJOR" -lt 18 ]; then
    echo "[WARN] Node.js hien tai ($(node -v)) nho hon 18."
    NEED_NODE=1
  fi
fi

if [ "$NEED_NODE" -eq 1 ]; then
  install_node
fi

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Khong tim thay Node.js sau khi cai dat. Hay mo lai terminal va chay lai ./start.sh"
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "[ERROR] Node.js ($(node -v)) van nho hon 18. Vui long cap nhat thu cong."
  exit 1
fi
echo "Node.js: $(node -v)"

if ! command -v npm >/dev/null 2>&1; then
  echo "[ERROR] Khong tim thay npm trong PATH."
  exit 1
fi

# Optional tools stay disabled after running the uninstaller.
if [ ! -f "$SCRIPT_DIR/.optional-tools-disabled" ]; then
# 2. Check & auto-install FFmpeg & FFprobe
if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  install_ffmpeg
fi

if command -v ffmpeg >/dev/null 2>&1 && command -v ffprobe >/dev/null 2>&1; then
  echo "FFmpeg: $(ffmpeg -version 2>/dev/null | head -n 1)"
else
  echo "[WARN] Chua tim thay ffmpeg/ffprobe trong PATH (neu vua cai tren Windows, hay mo lai terminal)."
  echo "       Tab Manga & PDF van hoat dong binh thuong."
fi

# 2b. Check & auto-install yt-dlp / gallery-dl (for IG/FB/X tab)
if ! is_tool_working yt-dlp --version || ! is_tool_working gallery-dl --version; then
  install_social_tools
fi
is_tool_working yt-dlp --version && echo "yt-dlp: $(yt-dlp --version 2>/dev/null | head -n 1)" || echo "[WARN] Chua co yt-dlp trong PATH."
is_tool_working gallery-dl --version && echo "gallery-dl: $(gallery-dl --version 2>/dev/null | head -n 1)" || echo "[WARN] Chua co gallery-dl trong PATH."

# 2c. Check & auto-install rclone (for Google Drive sync)
if ! is_tool_working rclone version; then
  install_rclone
fi
is_tool_working rclone version && echo "rclone: $(rclone version 2>/dev/null | head -n 1)" || echo "[WARN] Chua co rclone trong PATH."

# 2d. Install WARP on first launch; keep the app usable if installation is declined/fails.
ensure_warp || echo "[WARN] Chua cai/hoan tat WARP. App van mo; tai qua WARP chi chay sau khi Kiem tra WARP thanh cong."

else
  echo "[INFO] Che do chi mo web: bo qua cai dat cong cu tuy chon."
fi

# 3. Check & auto-install npm dependencies
cd "$APP_DIR"
if [ ! -d "node_modules" ] || [ ! -d "node_modules/mupdf" ] || [ ! -d "node_modules/teleproto" ]; then
  echo "[INFO] Dang cai dat thu vien Node.js (npm install)..."
  npm install
fi

echo "Dang khoi dong Yophoon X20 Toolkit..."
exec node src/server.js "$@"
