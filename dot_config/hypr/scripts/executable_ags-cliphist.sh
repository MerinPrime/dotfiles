#!/usr/bin/env bash

if pgrep -f "gjs -m /run/user/1000/ags.js" >/dev/null; then
  ags toggle clipboard
else
  ags run ~/.config/ags/app.ts >/dev/null 2>&1 &
  sleep 0.2
  ags toggle clipboard
fi
