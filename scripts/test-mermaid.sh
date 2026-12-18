#!/usr/bin/env bash

# ============================================================================
# WRAPPER: This script forwards to scripts/test/integration/mermaid
# 
# The canonical location is scripts/test/integration/mermaid. This wrapper
# exists for backward compatibility with existing workflows.
# ============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec "$SCRIPT_DIR/test/integration/mermaid" "$@"
