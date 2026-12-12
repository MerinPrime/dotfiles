#!/usr/bin/env bash
# Cache DDC/CI buses and set initial monitor/device brightness on session startup.

CACHE_DIR="/tmp/merinshell"
BUS_CACHE="$CACHE_DIR/ddc_buses"
mkdir -p "$CACHE_DIR"

if [[ -s "$BUS_CACHE" ]] && grep -q ':' "$BUS_CACHE"; then
    mapfile -t entries < "$BUS_CACHE"
else
    mapfile -t entries < <(ddcutil detect --brief 2>/dev/null | awk '
        /I2C bus:/ { sub(/.*\/dev\/i2c-/, "", $0); bus=$1 }
        /DRM connector:/ { sub(/.*card[0-9]+-/, "", $0); conn=$1; if (bus != "" && conn != "") print conn ":" bus }
    ')
    if (( ${#entries[@]} > 0 )); then
        printf '%s\n' "${entries[@]}" > "$BUS_CACHE"
    fi
fi

read -r hw_pct gamma_pct temp_k rgb_pct < <(python3 -c '
from datetime import datetime
now = datetime.now()
m = now.hour * 60 + now.minute
if 400 <= m < 460:
    t = (m - 400) / 60.0
    hw, gamma, temp, rgb = 35 * t, 75 + 25 * t, 3700 + 2800 * t, 80 * t
elif 460 <= m < 1200:
    hw, gamma, temp, rgb = 35, 100, 6500, 80
elif 1200 <= m < 1320:
    t = (m - 1200) / 120.0
    hw, gamma, temp, rgb = 35 * (1 - t), 100, 6500 - 2000 * t, 80 - 55 * t
elif 1320 <= m < 1390:
    t = (m - 1320) / 70.0
    hw, gamma, temp, rgb = 0, 100 - 25 * t, 4500 - 800 * t, 25 - 15 * t
else:
    hw, gamma, temp, rgb = 0, 75, 3700, 0
print(round(hw), round(gamma), round(temp), round(rgb))
')

for entry in "${entries[@]}"; do
    bus="${entry##*:}"
    ddcutil --bus "$bus" setvcp 10 "$hw_pct" --noverify --sleep-multiplier .05 >/dev/null 2>&1 &
done

wait
