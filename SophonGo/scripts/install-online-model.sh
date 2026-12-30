#!/usr/bin/env bash
set -euo pipefail
umask 077
data=${SOPHON_GO_DATA:-${XDG_DATA_HOME:-$HOME/.local/share}/sophon-go}
cache="$data/downloads"
net=kata1-tf3-b11c768-s12382M-d6533M
sha=956c98c653825131233ca63ffe39f2a2270db957faf8650cddc8a60165b438a1
mkdir -p "$cache"
if [[ -f "$cache/$net.bin.gz" ]] && [[ $(sha256sum "$cache/$net.bin.gz" | cut -d ' ' -f 1) == "$sha" ]]; then
    echo 'Pinned online model is verified.'
    exit 0
fi
stage=$(mktemp "$cache/.online-model.XXXXXXXX")
trap 'rm -f -- "$stage"' EXIT
curl --proto '=https' --proto-redir '=https' --fail --location --silent --show-error \
    --connect-timeout 15 --max-time 600 --retry 2 \
    "https://media.katagotraining.org/uploaded/networks/models/kata1/$net.bin.gz" -o "$stage"
[[ $(sha256sum "$stage" | cut -d ' ' -f 1) == "$sha" ]] || { echo 'Model checksum mismatch.' >&2; exit 1; }
mv "$stage" "$cache/$net.bin.gz"
echo 'Pinned online model installed and verified.'
