#!/bin/sh
# Point d'entrée du conteneur mobile.
if [ "$EXPO_USE_POLLING" = "true" ]; then
  node scripts/watch-polling.js &
fi
exec npx expo start "$@"
