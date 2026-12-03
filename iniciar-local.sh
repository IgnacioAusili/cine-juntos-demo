#!/bin/sh
set -eu

project_root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

node_is_supported() {
  command -v node >/dev/null 2>&1 || return 1
  node_version=$(node --version 2>/dev/null || true)
  node_major=$(printf '%s' "$node_version" | sed -E 's/^v([0-9]+)\..*/\1/')
  case "$node_major" in
    ''|*[!0-9]*) return 1 ;;
  esac
  [ "$node_major" -ge 22 ] && command -v npm >/dev/null 2>&1
}

use_cached_node() {
  cache_base=${XDG_CACHE_HOME:-"$HOME/.cache"}
  node_cache="$cache_base/cine-juntos/node-v22"
  for cached_node in "$node_cache"/v22.*; do
    [ -x "$cached_node/bin/node" ] || continue
    [ -x "$cached_node/bin/npm" ] || continue
    PATH="$cached_node/bin:$PATH"
    export PATH
    return 0
  done
  return 1
}

download_file() {
  if command -v curl >/dev/null 2>&1; then
    curl --fail --location --silent --show-error "$1" --output "$2"
  elif command -v wget >/dev/null 2>&1; then
    wget --quiet "$1" --output-document="$2"
  else
    echo "Para descargar Node.js hace falta curl o wget." >&2
    exit 1
  fi
}

if ! node_is_supported && ! use_cached_node; then
  system=$(uname -s)
  machine=$(uname -m)
  case "$system:$machine" in
    Darwin:x86_64) platform=darwin; architecture=x64 ;;
    Darwin:arm64|Darwin:aarch64) platform=darwin; architecture=arm64 ;;
    Linux:x86_64|Linux:amd64) platform=linux; architecture=x64 ;;
    Linux:arm64|Linux:aarch64) platform=linux; architecture=arm64 ;;
    *)
      echo "No hay una instalación automática de Node.js 22 para $system/$machine." >&2
      exit 1
      ;;
  esac

  cache_base=${XDG_CACHE_HOME:-"$HOME/.cache"}
  node_cache="$cache_base/cine-juntos/node-v22"
  mkdir -p "$node_cache"
  temporary_directory=$(mktemp -d "$node_cache/.download.XXXXXX")
  trap 'rm -rf "$temporary_directory"' EXIT HUP INT TERM

  echo "Node.js 22 no está disponible. Descargando la versión compatible..."
  checksums="$temporary_directory/SHASUMS256.txt"
  download_file "https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt" "$checksums"
  checksum_line=$(grep -E "^[[:xdigit:]]{64}[[:space:]]+node-v22\..*-${platform}-${architecture}\.tar\.gz$" "$checksums" | head -n 1 || true)
  if [ -z "$checksum_line" ]; then
    echo "No se encontró el paquete oficial de Node.js para $platform/$architecture." >&2
    exit 1
  fi

  expected_hash=$(printf '%s\n' "$checksum_line" | awk '{print $1}')
  archive_name=$(printf '%s\n' "$checksum_line" | awk '{print $2}')
  archive="$temporary_directory/$archive_name"
  download_file "https://nodejs.org/dist/latest-v22.x/$archive_name" "$archive"

  if command -v sha256sum >/dev/null 2>&1; then
    actual_hash=$(sha256sum "$archive" | awk '{print $1}')
  elif command -v shasum >/dev/null 2>&1; then
    actual_hash=$(shasum -a 256 "$archive" | awk '{print $1}')
  else
    echo "No se encontró sha256sum ni shasum para verificar la descarga." >&2
    exit 1
  fi
  if [ "$actual_hash" != "$expected_hash" ]; then
    echo "La verificación SHA-256 de Node.js falló; no se instalará el archivo." >&2
    exit 1
  fi

  archive_directory=${archive_name%.tar.gz}
  version=${archive_directory#node-}
  installed_node="$node_cache/$version"
  if [ ! -x "$installed_node/bin/node" ]; then
    tar -xzf "$archive" -C "$temporary_directory"
    if [ -e "$installed_node" ]; then
      case "$installed_node" in
        "$node_cache"/*) rm -rf "$installed_node" ;;
        *) echo "La ruta de instalación de Node.js no es válida." >&2; exit 1 ;;
      esac
    fi
    mv "$temporary_directory/$archive_directory" "$installed_node"
  fi
  PATH="$installed_node/bin:$PATH"
  export PATH
fi

cd "$project_root"
exec npm run start:local -- "$@"
