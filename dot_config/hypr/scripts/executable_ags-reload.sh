#!/usr/bin/env bash
ags quit 2>/dev/null
pkill -9 -f "gjs -m /run/user/1000/ags.js" 2>/dev/null
pkill -9 -f "ags run" 2>/dev/null
sleep 0.2
setsid -f ags run ~/.config/ags/app.ts >/dev/null 2>&1
