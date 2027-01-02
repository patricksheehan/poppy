#!/bin/bash
# Prints a time zone in which it will be <hour> in <minutes>, when the screenshots are taken: zone.sh <hour> <minutes>
# The simulators use it, so that the status bar, the widget and the app's "Last updated" all show that hour.
set -euo pipefail
hour=$1 soon=-v+${2}M
[[ $hour =~ ^[0-9]+$ ]] && (( hour >= 5 && hour <= 21 )) || { echo "The hour must be from 5 to 21" >&2; exit 1; }
ahead=$(( (hour - 10#$(date -u "$soon" +%H) + 36) % 24 - 12 )) # of UTC, from -12 to 11
zone=Etc/GMT$(printf '%+d' $(( -ahead ))) # these names have the sign the other way round
(( 10#$(TZ=$zone date "$soon" +%H) == hour ))
echo "$zone"
