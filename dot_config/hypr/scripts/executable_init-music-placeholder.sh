#!/usr/bin/env bash
PH=(
  "sqwrtick"
  "ymeret' v odinochestve"
  ".mxxr1n priime"
)
printf '%s\n' "${PH[RANDOM % ${#PH[@]}]}" > /tmp/music_placeholder
