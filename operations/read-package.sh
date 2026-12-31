#!/bin/sh
set -eu
id=${SSH_ORIGINAL_COMMAND:-}
case "$id" in
  *[!A-Z0-9]*|'') exit 1 ;;
esac
test "${#id}" = 26
exec /bin/cat "/var/lib/cloudbreak-packages/$id"
