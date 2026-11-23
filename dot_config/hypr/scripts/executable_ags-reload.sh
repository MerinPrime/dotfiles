#!/usr/bin/env bash
ags quit 2>/dev/null
pkill -9 -f "gjs -m /run/user/1000/ags.js" 2>/dev/null
pkill -9 -f "ags run" 2>/dev/null
pkill -9 -f "cava -p /tmp/ags_cava.conf" 2>/dev/null
sleep 0.2
setsid -f ags run ~/.config/ags/app.ts >/tmp/ags.log 2>&1
