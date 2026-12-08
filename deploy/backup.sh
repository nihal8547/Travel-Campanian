#!/bin/sh
# Daily database backup inside the backup container. Keeps the last 14 dumps.
while true; do
  pg_dump -h db -U wayla -Fc wayla > "/backups/wayla-$(date +%F).dump"
  ls -1t /backups/wayla-*.dump 2>/dev/null | tail -n +15 | xargs -r rm -f
  sleep 86400
done
