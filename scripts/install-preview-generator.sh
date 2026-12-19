#!/usr/bin/env bash
# Feature: ZER0-004

# ============================================================================
# WRAPPER: This script forwards to scripts/features/install-preview-generator
# 
# The canonical location is scripts/features/install-preview-generator. This
# wrapper exists for backward compatibility with existing workflows.
# ============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec "$SCRIPT_DIR/features/install-preview-generator" "$@"
