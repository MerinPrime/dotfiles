#!/usr/bin/env bash
# Set initial monitor brightness across all displays once on session startup.

hour=$((10#$(date +%H)))

if (( hour >= 7 && hour < 12 )); then
	target=50
elif (( hour >= 12 && hour < 21 )); then
	target=100
else
	target=0
fi

mapfile -t buses < <(ddcutil detect --brief 2>/dev/null | sed -n 's/.*\/dev\/i2c-\([0-9]\+\).*/\1/p' | sort -u)

for bus in "${buses[@]}"; do
	ddcutil --bus "$bus" setvcp 10 "$target" --noverify --sleep-multiplier .05 >/dev/null 2>&1 &
done
wait
