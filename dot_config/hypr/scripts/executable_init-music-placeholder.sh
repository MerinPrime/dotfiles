#!/usr/bin/env bash
PH=(
  "sqwrtick"
  "ymeret' v odinochestve"
  ".mxxr1n priime"
)
mkdir -p /tmp/merinshell
printf '%s\n' "${PH[RANDOM % ${#PH[@]}]}" > /tmp/merinshell/music_placeholder
