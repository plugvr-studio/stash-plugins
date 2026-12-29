#!/usr/bin/env bash
# AGPLv3.0
# https://github.com/stashapp/CommunityScripts/blob/main/LICENSE
set -euo pipefail

# Resolve the checkout even when invoked from outside it. Use the same YAML
# parser and file list for packaging and validation.
CDPATH= cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")"
exec ruby scripts/build-site.rb "$@"
