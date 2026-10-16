#!/bin/sh
# Point d'entrée du conteneur mobile.
if [ "$EXPO_USE_POLLING" = "true" ]; then
  node scripts/watch-polling.js &
fi
node scripts/qr.js
exec npx expo start "$@"
