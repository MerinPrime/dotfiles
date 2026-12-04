#!/usr/bin/env bash
hyprctl dispatch 'hl.dsp.submap("reset")' >/dev/null 2>&1 || true
pkill -9 -x qs 2>/dev/null || true
pkill -9 -f '[c]ava -p /tmp/qs_cava.conf' 2>/dev/null || true
sleep 0.2
setsid -f qs >/tmp/qs.log 2>&1
