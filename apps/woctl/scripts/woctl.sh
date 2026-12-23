#!/bin/sh

# npm's bin remains cli.js for platforms without a POSIX shell. This optional
# launcher can be symlinked into PATH without losing its package-relative entry.
entry=$0
case $entry in
  /*) ;;
  *) entry=$PWD/$entry ;;
esac
while [ -L "$entry" ]; do
  link=$(readlink "$entry") || exit 1
  case $link in
    /*) entry=$link ;;
    *) entry=${entry%/*}/$link ;;
  esac
done
entry=${entry%/*}/cli.js

if command -v bun >/dev/null 2>&1; then
  # Don't run project preloads, import project dotenv, or fetch missing packages.
  # Choose the runtime before execution; never retry a failed command in Node.
  exec bun --config=/dev/null --no-env-file --no-install "$entry" "$@"
fi
exec node "$entry" "$@"
