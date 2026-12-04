#!/usr/bin/env bash
# Remove only the named optional tools; never run apt autoremove or delete user data.
set -uo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
main() {
  if ! command -v apt-get >/dev/null || ! command -v dpkg-query >/dev/null; then
    echo '[ERROR] File nay danh cho Ubuntu/Debian (APT).'; return 1
  fi
  echo 'Go: Cloudflare WARP, gallery-dl, yt-dlp, rclone, FFmpeg/FFprobe.'
  echo 'Cac cong cu nay co the dang duoc ung dung khac su dung.'
  echo 'Giu Node.js/npm, Python, thu vien web, cau hinh va file da tai.'
  echo 'Sau khi go, launcher se chi mo web, khong tu cai lai cac cong cu nay.'
  local answer
  read -r -p 'Nhap GO de xac nhan: ' answer || return 1
  [[ "$answer" == GO ]] || { echo 'Da huy.'; return 0; }
  touch "$ROOT/.optional-tools-disabled" || return 1
  local failed=0 tool status plan package
  local -a packages=() admin=()
  if [[ $EUID -ne 0 ]]; then admin=(sudo); fi
  for tool in gallery-dl yt-dlp; do
    if command -v pipx >/dev/null && pipx list --short 2>/dev/null | awk '{print $1}' | grep -Fxq "$tool"; then
      pipx uninstall "$tool" || failed=1
    fi
    if command -v python3 >/dev/null && python3 -m pip show "$tool" >/dev/null 2>&1; then
      PIP_BREAK_SYSTEM_PACKAGES=1 python3 -m pip uninstall -y "$tool" || failed=1
    fi
  done
  for tool in cloudflare-warp gallery-dl yt-dlp rclone ffmpeg; do
    status="$(dpkg-query -W -f='${Status}' "$tool" 2>/dev/null || true)"
    [[ "$status" == 'install ok installed' ]] && packages+=("$tool")
  done
  if (( ${#packages[@]} )); then
    # Refuse a plan that would also remove unrelated applications or web dependencies.
    if ! plan="$(LC_ALL=C apt-get -s remove --no-auto-remove "${packages[@]}" 2>&1)"; then
      printf '%s\n' "$plan"; failed=1
    else
      local safe=1
      while read -r package; do
        case "${package%%:*}" in cloudflare-warp|gallery-dl|yt-dlp|rclone|ffmpeg) ;; *) safe=0 ;; esac
      done < <(printf '%s\n' "$plan" | awk '$1 == "Remv" {print $2}')
      if (( safe )); then
        "${admin[@]}" apt-get remove --no-auto-remove -y "${packages[@]}" || failed=1
      else
        echo '[WARN] APT se go them ung dung khac; da bo qua go bang APT.'; failed=1
      fi
    fi
  fi
  hash -r
  for tool in warp-cli gallery-dl yt-dlp rclone ffmpeg ffprobe; do
    if command -v "$tool" >/dev/null; then
      echo "[WARN] Van con $tool: $(command -v "$tool"). Co the la ban cai thu cong/manager khac."
      failed=1
    fi
  done
  echo 'Da tat tu dong cai cong cu tuy chon. Xoa .optional-tools-disabled o thu muc goc de bat lai.'
  (( failed == 0 )) && echo '[OK] Da go cac cong cu tuy chon.'
  return "$failed"
}
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main
  result=$?
  if [[ -t 0 ]]; then read -r -p 'Nhan Enter de dong...' _ || true; fi
  exit "$result"
fi
