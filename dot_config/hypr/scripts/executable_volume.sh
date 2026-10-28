#!/bin/bash

get_vol() {
  pactl get-sink-volume @DEFAULT_SINK@ | grep -Po '\d+(?=%)' | head -1
}

get_mute() {
  pactl get-sink-mute @DEFAULT_SINK@ | grep -Po 'Mute: \Kyes|no'
}

CUR_VOL=$(get_vol)

case $1 in
raise)
  if [ "$CUR_VOL" -ge 100 ]; then
    pactl set-sink-volume @DEFAULT_SINK@ 100%
  else
    pactl set-sink-volume @DEFAULT_SINK@ +5%
  fi
  ;;
lower)
  if [ "$CUR_VOL" -le 5 ]; then
    pactl set-sink-volume @DEFAULT_SINK@ 0%
  else
    pactl set-sink-volume @DEFAULT_SINK@ -5%
  fi
  ;;
mute)
  pactl set-sink-mute @DEFAULT_SINK@ toggle
  ;;
esac

NEW_VOL=$(get_vol)
IS_MUTE=$(get_mute)

if [ "$IS_MUTE" = "yes" ]; then
  notify-send -a "Volume" -i "audio-volume-muted-symbolic" -e -t 1500 \
    -h string:x-canonical-private-synchronous:volume \
    -h int:value:0 \
    "Volume" "Muted"
else
  ICON="audio-volume-high-symbolic"
  if [ "$NEW_VOL" -le 30 ]; then
    ICON="audio-volume-low-symbolic"
  elif [ "$NEW_VOL" -le 70 ]; then
    ICON="audio-volume-medium-symbolic"
  fi
  notify-send -a "Volume" -i "$ICON" -e -t 1500 \
    -h string:x-canonical-private-synchronous:volume \
    -h int:value:"$NEW_VOL" \
    "Volume" "$NEW_VOL%"
fi
