#!/bin/bash

# Core Test Suite for zer0-mistakes Jekyll Theme
# Combines unit, integration, and basic validation tests
# 
# This suite focuses on:
# - Theme file structure and syntax validation
# - Jekyll configuration and build process
# - Core functionality and dependencies
# - Basic integration testing

set -euo pipefail

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
NC='\033[0m' # No Color

# Test configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
TEST_RESULTS_DIR="$SCRIPT_DIR/results"

# Load test configuration from test.conf if available
_load_test_config() {
    local config_file="${SCRIPT_DIR}/test.conf"
    if [[ -f "$config_file" ]]; then
        # shellcheck source=/dev/null
        source "$config_file"
    fi
}
_load_test_config

# Default values (can be overridden by test.conf or command line)
VERBOSE="${VERBOSE:-false}"
COVERAGE="${COVERAGE:-false}"
FORMAT="${FORMAT:-text}"
TIMEOUT="${TEST_TIMEOUT_DEFAULT:-300}"

# Test counters
TESTS_TOTAL=0
TESTS_PASSED=0
TESTS_FAILED=0
TESTS_SKIPPED=0

# Logging functions
log_info() { echo -e "${BLUE}[INFO]${NC} $1"; }
log_success() { echo -e "${GREEN}[SUCCESS]${NC} $1"; }
log_warning() { echo -e "${YELLOW}[WARNING]${NC} $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }
log_test() { echo -e "${PURPLE}[TEST]${NC} $1"; }

# Parse command line arguments
parse_arguments() {
    while [[ $# -gt 0 ]]; do
        case $1 in
            --verbose|-v) VERBOSE=true; shift ;;
            --coverage|-c) COVERAGE=true; shift ;;
            --format|-f) FORMAT="$2"; shift 2 ;;
            --timeout|-t) TIMEOUT="$2"; shift 2 ;;
            --help|-h) show_help; exit 0 ;;
            *) log_error "Unknown option: $1"; show_help; exit 1 ;;
        esac
    done
}

show_help() {
    cat << EOF
Core Test Suite for zer0-mistakes Jekyll Theme

USAGE:
    $0 [OPTIONS]

DESCRIPTION:
    Runs core functionality tests including unit tests, integration tests,
    and basic validation tests for the Jekyll theme.

OPTIONS:
    -v, --verbose      Enable verbose output
    -c, --coverage     Generate coverage reports
    -f, --format       Output format: text, json, xml (default: text)
    -t, --timeout      Test timeout in seconds (default: ${TEST_TIMEOUT_DEFAULT:-300})
    -h, --help         Show this help message

EXAMPLES:
    $0                 # Run all core tests
    $0 --verbose       # Run with detailed output
    $0 --format json   # Generate JSON output
EOF
}

# Test execution functions
run_test() {
    local test_name="$1"
    local test_function="$2"
    local category="${3:-core}"
    
    log_test "Running: $test_name"
    TESTS_TOTAL=$((TESTS_TOTAL + 1))
    
    local start_time
    start_time=$(date +%s)
    local test_result="FAIL"
    local error_message=""
    
    if eval "$test_function" 2>&1; then
        test_result="PASS"
        TESTS_PASSED=$((TESTS_PASSED + 1))
        log_success "$test_name"
    else
        local exit_code=$?
        test_result="FAIL"
        TESTS_FAILED=$((TESTS_FAILED + 1))
        
        if [[ $exit_code -eq 124 ]]; then
            error_message="Timeout after ${TIMEOUT}s"
        else
            error_message="Exit code: $exit_code"
        fi
        
        log_error "$test_name - $error_message"
    fi
    
    local end_time
    end_time=$(date +%s)
    local duration=$((end_time - start_time))
    
    # Record test result
    local result_file
    result_file="$TEST_RESULTS_DIR/core_test_$(date +%s%N).json"
    cat > "$result_file" << EOF
{
  "name": "$test_name",
  "category": "$category",
  "result": "$test_result",
  "duration": $duration,
  "error_message": "$error_message",
  "timestamp": "$(date -Iseconds)"
}
EOF

    if [[ "$test_result" == "FAIL" ]]; then
        return 1
    fi
    return 0
}

#
# UNIT TESTS
#

test_file_structure() {
    log_info "Validating theme file structure..."
    
    cd "$PROJECT_ROOT"
    
    # Test required files exist
    local required_files=(
        "README.md"
        "LICENSE"
        "_config.yml"
        "Gemfile"
        "jekyll-theme-zer0.gemspec"
        "package.json"
    )
    
    for file in "${required_files[@]}"; do
        if [[ ! -f "$file" ]]; then
            log_error "Required file missing: $file"
            return 1
        fi
    done
    
    # Test required directories exist
    local required_dirs=(
        "_layouts"
        "_includes"
        "_sass"
        "assets"
    )
    
    for dir in "${required_dirs[@]}"; do
        if [[ ! -d "$dir" ]]; then
            log_error "Required directory missing: $dir"
            return 1
        fi
    done
    
    log_success "File structure validation passed"
    return 0
}

test_yaml_syntax() {
    log_info "Validating YAML file syntax..."
    
    cd "$PROJECT_ROOT"
    
    # Test main configuration files
    local yaml_files=(
        "_config.yml"
        "_config_dev.yml"
    )
    
    if command -v ruby &>/dev/null; then
        for yaml_file in "${yaml_files[@]}"; do
            if [[ -f "$yaml_file" ]]; then
                if ruby -e "require 'yaml'; YAML.load_file('$yaml_file')" 2>&1 | grep -v "Ignoring.*because its extensions are not built" | grep -q "Error\|Exception"; then
                    log_error "$yaml_file contains syntax errors"
                    return 1
                else
                    log_success "$yaml_file syntax is valid"
                fi
            fi
        done
    else
        log_warning "Ruby not available for YAML validation"
    fi
    
    # Test data files
    if [[ -d "_data" ]]; then
        find "_data" -name "*.yml" -o -name "*.yaml" | while read -r file; do
            if command -v ruby &>/dev/null; then
                if ruby -e "require 'yaml'; YAML.load_file('$file')" 2>&1 | grep -v "Ignoring.*because its extensions are not built" | grep -q "Error\|Exception"; then
                    log_error "$file contains syntax errors"
                    return 1
                fi
            fi
        done
    fi
    
    return 0
}

# Meta-tests for the checks in this file: a check that can never fail is worse
# than no check, because it reads green (T-049 / #460). test_core_checks.sh
# drives test_liquid_templates and check_gem_contents against fixtures that are
# known-good and known-bad, and fails if either verdict is wrong.
test_core_check_specs() {
    bash "$SCRIPT_DIR/test_core_checks.sh" > "$TEST_RESULTS_DIR/core_checks.log" 2>&1 \
        || { tail -20 "$TEST_RESULTS_DIR/core_checks.log"; return 1; }
}

# Test plugin unit specs (T-011: content statistics, theme version, config sanitizer)
test_plugin_unit_specs() {
    if command -v ruby &>/dev/null; then
        ruby "$SCRIPT_DIR/test_plugins.rb" > /dev/null 2>&1
    else
        log_warning "ruby not available, skipping plugin unit specs"
        return 0
    fi
}

# Test the preview-image engine unit specs (ZER0-004: provider framework,
# front-matter editor, SVG sanitizer, credential chain — zero network)
test_preview_generator_unit_specs() {
    if ! command -v python3 &>/dev/null; then
        log_warning "python3 not available, skipping preview generator unit specs"
        return 0
    fi
    if ! python3 -c "import yaml" &>/dev/null; then
        log_warning "PyYAML not available, skipping preview generator unit specs"
        return 0
    fi
    python3 "$SCRIPT_DIR/test_preview_generator.py" > /dev/null 2>&1
}

test_gemspec_validity() {
    log_info "Validating gemspec file..."
    
    cd "$PROJECT_ROOT"
    
    if command -v ruby &>/dev/null; then
        if ruby -c jekyll-theme-zer0.gemspec &>/dev/null; then
            log_success "Gemspec syntax is valid"
        else
            log_error "Gemspec contains syntax errors"
            return 1
        fi
        
        # Test gemspec can be built
        if gem build jekyll-theme-zer0.gemspec --quiet &>/dev/null; then
            log_success "Gemspec builds correctly"
            # Clean up the built gem
            rm -f jekyll-theme-zer0-*.gem
        else
            log_error "Gemspec cannot be built"
            return 1
        fi
    else
        log_warning "Ruby not available for gemspec validation"
    fi
    
    return 0
}

test_package_json_validity() {
    log_info "Validating package.json..."
    
    cd "$PROJECT_ROOT"
    
    if command -v jq &>/dev/null; then
        if jq empty package.json &>/dev/null; then
            log_success "package.json syntax is valid"
        else
            log_error "package.json contains syntax errors"
            return 1
        fi
        
        # Test version format
        if jq -r '.version' package.json | grep -E '^[0-9]+\.[0-9]+\.[0-9]+(\-[a-zA-Z0-9\.\-]+)?$' &>/dev/null; then
            log_success "package.json version format is valid"
        else
            log_error "package.json version format is invalid"
            return 1
        fi
    else
        log_warning "jq not available for package.json validation"
    fi
    
    return 0
}

test_version_consistency() {
    log_info "Testing version consistency..."
    
    cd "$PROJECT_ROOT"
    
    if command -v ruby &>/dev/null && command -v jq &>/dev/null; then
        local pkg_version
        local gem_version
        
        pkg_version=$(jq -r '.version' package.json 2>/dev/null || echo "")
        gem_version=$(grep -o 'spec.version.*=.*"[^"]*"' jekyll-theme-zer0.gemspec | sed 's/.*"\([^"]*\)".*/\1/' 2>/dev/null || echo "")
        
        if [[ -n "$pkg_version" && -n "$gem_version" ]]; then
            if [[ "$pkg_version" == "$gem_version" ]]; then
                log_success "Version consistency check passed: $pkg_version"
            else
                log_error "Version mismatch - package.json: $pkg_version, gemspec: $gem_version"
                return 1
            fi
        else
            log_warning "Could not extract versions for consistency check"
        fi
    else
        log_warning "Ruby or jq not available for version consistency check"
    fi
    
    return 0
}

#
# INTEGRATION TESTS
#

test_bundle_install() {
    log_info "Testing bundle install..."
    
    cd "$PROJECT_ROOT"
    
    if command -v bundle &>/dev/null; then
        # Check Ruby version first
        if command -v ruby &>/dev/null; then
            local ruby_version
            ruby_version=$(ruby -v | grep -o 'ruby [0-9]\+\.[0-9]\+' | cut -d' ' -f2)
            local ruby_major
            local ruby_minor
            ruby_major=$(echo "$ruby_version" | cut -d'.' -f1)
            ruby_minor=$(echo "$ruby_version" | cut -d'.' -f2)
            
            if [[ $ruby_major -lt 2 || ($ruby_major -eq 2 && $ruby_minor -lt 7) ]]; then
                log_warning "Ruby version $ruby_version is below required 2.7.0 - skipping bundle install"
                return 0
            fi
        fi
        
        if bundle check &>/dev/null || bundle install --quiet; then
            log_success "Bundle install completed successfully"
        else
            log_warning "Bundle install failed (may be due to environment or dependency issues)"
            # Don't fail the test as this might be expected in some environments
        fi
    else
        log_warning "Bundler not available for bundle install test"
    fi
    
    return 0
}

test_jekyll_build() {
    log_info "Testing Jekyll build process..."
    
    cd "$PROJECT_ROOT"
    
    if command -v bundle &>/dev/null; then
        # Check Ruby version first
        if command -v ruby &>/dev/null; then
            local ruby_version
            ruby_version=$(ruby -v | grep -o 'ruby [0-9]\+\.[0-9]\+' | cut -d' ' -f2)
            local ruby_major
            local ruby_minor
            ruby_major=$(echo "$ruby_version" | cut -d'.' -f1)
            ruby_minor=$(echo "$ruby_version" | cut -d'.' -f2)
            
            if [[ $ruby_major -lt 2 || ($ruby_major -eq 2 && $ruby_minor -lt 7) ]]; then
                log_warning "Ruby version $ruby_version is below required 2.7.0 - skipping Jekyll build test"
                return 0
            fi
        fi
        
        # Check if Jekyll is available
        if ! command -v jekyll &>/dev/null; then
            log_warning "Jekyll not available for build test"
            return 0
        fi
        
        # Build into a temp destination (avoid copying the whole repo, which can be memory-heavy)
        local temp_site
        temp_site=$(mktemp -d -t jekyll-build-test-XXXXXX)

        # Set PAGES_REPO_NWO for jekyll-github-metadata gem (required in CI environments)
        export PAGES_REPO_NWO="${PAGES_REPO_NWO:-bamr87/zer0-mistakes}"

        local jekyll_configs="$PROJECT_ROOT/_config.yml,$PROJECT_ROOT/docker/config/docker-build.yml"
        local build_log="$temp_site/jekyll-build.log"
        local jekyll_status=0

        if [[ "$VERBOSE" == "true" ]]; then
            log_info "Jekyll build (verbose; Liquid warnings appear in output)"
            JEKYLL_ENV=production bundle exec jekyll build \
                --config "$jekyll_configs" \
                --source "$PROJECT_ROOT" \
                --destination "$temp_site/_site" \
                2>&1 | tee "$build_log"
            jekyll_status=${PIPESTATUS[0]}
            if [[ "$jekyll_status" -eq 0 ]] && grep -qiE 'liquid warning' "$build_log" 2>/dev/null; then
                log_warning "Liquid warnings were emitted during Jekyll build (see output above)"
            fi
        elif JEKYLL_ENV=production bundle exec jekyll build \
            --config "$jekyll_configs" \
            --source "$PROJECT_ROOT" \
            --destination "$temp_site/_site" \
            --quiet; then
            jekyll_status=0
        else
            jekyll_status=$?
        fi

        if [[ "$jekyll_status" -ne 0 ]]; then
            log_error "Jekyll build failed"
            cd "$PROJECT_ROOT"
            rm -rf "$temp_site"
            return 1
        fi

        log_success "Jekyll build completed successfully"

        # Test that essential files were generated
        if [[ -f "$temp_site/_site/index.html" ]]; then
            log_success "index.html generated correctly"
        else
            log_error "index.html not generated"
            cd "$PROJECT_ROOT"
            rm -rf "$temp_site"
            return 1
        fi

        # Test that assets were processed
        if find "$temp_site/_site/assets" -name "*.css" 2>/dev/null | head -1 | grep -q .; then
            log_success "CSS assets processed correctly"
        else
            log_warning "No CSS assets found in _site/assets"
        fi

        # Theme CSS output: main bundle contains docs-layout + theme rules
        local main_css
        main_css=$(find "$temp_site/_site/assets/css" -maxdepth 1 \( -name 'main.css' -o -name 'main-*.css' \) 2>/dev/null | head -1)
        if [[ -n "${main_css}" && -f "${main_css}" ]]; then
            local css_size
            css_size=$(stat -f%z "${main_css}" 2>/dev/null || stat -c%s "${main_css}" 2>/dev/null || echo 0)
            if [[ "${css_size}" -lt 8000 ]]; then
                log_error "Compiled main CSS unexpectedly small (${css_size} bytes): ${main_css}"
                cd "$PROJECT_ROOT"
                rm -rf "$temp_site"
                return 1
            fi
            if ! grep -qE 'bd-layout|\.bd-layout' "${main_css}"; then
                log_error "Compiled CSS missing docs-layout selectors (bd-layout): ${main_css}"
                cd "$PROJECT_ROOT"
                rm -rf "$temp_site"
                return 1
            fi
            log_success "Theme CSS output contains expected layout rules"
        else
            log_warning "main.css not found under _site/assets/css (check Jekyll asset pipeline)"
        fi

        # Giscus comments: a comment-enabled page must render the widget with a
        # non-empty data-repo-id (proves site.giscus.* interpolated correctly).
        local giscus_page
        giscus_page=$(grep -rl '<script src="https://giscus.app/client.js"' "$temp_site/_site" --include='*.html' 2>/dev/null | head -1)
        if [[ -n "$giscus_page" ]]; then
            if grep -A4 '<script src="https://giscus.app/client.js"' "$giscus_page" | grep -qE 'data-repo-id="[^"]+"'; then
                log_success "Giscus widget rendered with interpolated repo ID"
            else
                log_error "Giscus widget rendered with EMPTY data-repo-id (config key/typo regression): $giscus_page"
                cd "$PROJECT_ROOT"
                rm -rf "$temp_site"
                return 1
            fi
            # The four configurable attributes (issue #574) fall back to the
            # include's defaults when _config.yml leaves them unset, so each must
            # render a value. test/test_giscus_config.rb pins the exact defaults.
            local giscus_attr
            for giscus_attr in data-mapping data-input-position data-theme data-lang; do
                if ! grep -A12 '<script src="https://giscus.app/client.js"' "$giscus_page" | grep -qE "${giscus_attr}=\"[^\"]+\""; then
                    log_error "Giscus widget rendered with an EMPTY ${giscus_attr} (lost its default?): $giscus_page"
                    cd "$PROJECT_ROOT"
                    rm -rf "$temp_site"
                    return 1
                fi
            done
            log_success "Giscus widget rendered its mapping, input position, theme and language"
        else
            log_error "No built page rendered the Giscus widget (comments disabled or include broken)"
            cd "$PROJECT_ROOT"
            rm -rf "$temp_site"
            return 1
        fi

        # Nav anchors must separate every attribute (issue #465). The two static
        # guards check the template; this one checks the delivered bytes, where
        # both branches of every aria-current conditional have been taken across
        # the build (one current page, several hundred non-current ones).
        local glued
        glued=$(grep -rhEo '<a [^>]*class="(nav-link|dropdown-item)[^"]*"[^>]*>' \
                    "$temp_site/_site" --include='*.html' 2>/dev/null \
                | grep -E '="[^"]*"[A-Za-z_:][A-Za-z0-9_:.-]*=' | head -5 || true)
        if [[ -n "$glued" ]]; then
            log_error "Built nav anchors glue attributes together (invalid HTML):"
            echo "$glued"
            cd "$PROJECT_ROOT"
            rm -rf "$temp_site"
            return 1
        fi
        log_success "Built nav anchors separate every attribute"

        # Cleanup
        rm -rf "$temp_site"
    else
        log_warning "Jekyll not available for build test"
    fi
    
    return 0
}

# Asserts a built .gem actually carries the theme payload.
#
# A .gem is an UNCOMPRESSED tar wrapping three gzipped members -- metadata.gz,
# data.tar.gz and checksums.yaml.gz. The previous implementation ran
# `tar -tzf` directly on the .gem, which printed "stdin: not in gzip format"
# four times and then fell through to a `log_warning` on BOTH branches, so a
# gem missing _layouts/ or assets/ entirely still passed (T-049 / #460).
# The payload has to be extracted to stdout and listed as its own archive.
#
# Exposed as a separate function so test/test_core_checks.sh can drive it
# against fixture gems without building the real one.
check_gem_contents() {
    local gem_file="$1"
    local contents

    if ! contents=$(tar -xOf "$gem_file" data.tar.gz 2>/dev/null | tar -tzf - 2>/dev/null); then
        log_error "Could not list data.tar.gz inside $gem_file (not a .gem?)"
        return 1
    fi

    if [[ -z "$contents" ]]; then
        log_error "$gem_file contains an empty data.tar.gz"
        return 1
    fi

    local missing=()
    local required
    for required in _layouts assets; do
        if ! grep -qE "^(\./)?${required}/" <<< "$contents"; then
            missing+=("${required}/")
        fi
    done

    if [[ ${#missing[@]} -gt 0 ]]; then
        log_error "Gem is missing required directories: ${missing[*]}"
        log_error "Check the file patterns in jekyll-theme-zer0.gemspec"
        return 1
    fi

    log_success "Gem contains _layouts/ and assets/ ($(grep -c . <<< "$contents") files)"
    return 0
}

test_gem_build() {
    log_info "Testing gem build process..."
    
    cd "$PROJECT_ROOT"
    
    if command -v gem &>/dev/null; then
        # Clean up any existing gem files
        rm -f jekyll-theme-zer0-*.gem
        
        if gem build jekyll-theme-zer0.gemspec --quiet; then
            log_success "Gem build completed successfully"
            
            # Test gem contents
            local gem_file
            gem_file=$(ls jekyll-theme-zer0-*.gem 2>/dev/null | head -1)
            
            if [[ -f "$gem_file" ]]; then
                if ! check_gem_contents "$gem_file"; then
                    rm -f jekyll-theme-zer0-*.gem
                    return 1
                fi

                # Clean up
                rm -f jekyll-theme-zer0-*.gem
            else
                log_error "Gem file not found after build"
                return 1
            fi
        else
            log_error "Gem build failed"
            return 1
        fi
    else
        log_warning "Gem command not available for build test"
    fi
    
    return 0
}

#
# VALIDATION TESTS
#

test_liquid_templates() {
    log_info "Validating Liquid templates..."
    
    cd "$PROJECT_ROOT"
    
    # Both loops used to be `find ... | while read`, which runs the body in a
    # SUBSHELL: the `return 1` on a match exited that subshell and the function
    # still returned 0, so neither check could ever fail the suite (T-049 /
    # #460). Reading from a process substitution keeps the body in this shell,
    # so `failed` survives the loop.
    local failed=0

    # Check layout files for basic Liquid syntax
    if [[ -d "_layouts" ]]; then
        while IFS= read -r layout; do
            # Check for balanced Liquid tags
            local open_tags
            local close_tags

            # Count against the layout with Liquid comment bodies blanked out
            # (newlines kept, so the line structure is unchanged). Liquid never
            # evaluates a comment, so prose there that quotes a delimiter --
            # root.html's "hence the `-%}` on both" -- is not a tag and must
            # not unbalance the count.
            # A stripper failure must fail loudly: empty output would count
            # 0 == 0 and make this check inert again.
            local stripped
            if ! stripped=$(perl -0pe 's/(\{%-?\s*comment\s*-?%\}.*?\{%-?\s*endcomment\s*-?%\})/"\n" x ($1 =~ tr{\n}{})/gse' "$layout"); then
                log_error "Could not strip Liquid comments from $layout"
                failed=1
                continue
            fi

            open_tags=$(grep -c "{%" <<< "$stripped" | tr -d '[:space:]' || echo "0")
            close_tags=$(grep -c "%}" <<< "$stripped" | tr -d '[:space:]' || echo "0")

            # Ensure we have valid numbers
            [[ -z "$open_tags" ]] && open_tags=0
            [[ -z "$close_tags" ]] && close_tags=0

            if [[ "$open_tags" -ne "$close_tags" ]]; then
                log_error "Unbalanced Liquid tags in $layout"
                failed=1
            fi
        done < <(find "_layouts" -name "*.html")
    fi

    # Check include files
    if [[ -d "_includes" ]]; then
        while IFS= read -r include; do
            # A NESTED output tag is `{{ a {{ b }} }}` -- an opening `{{` that
            # meets another `{{` before its own closing `}}`. The old pattern
            # `{{.*{{` matched any two SIBLING tags on one line, so it flagged
            # valid Liquid such as navigation/sidebar-pagetree.html's
            # `{{ _base }}{{ _section }}` inside a capture, and printed
            # [ERROR] on every clean run (64 of the includes matched it).
            # `[^}]*` cannot cross the first `}`, so siblings no longer match.
            if grep -qE '\{\{[^}]*\{\{' "$include"; then
                log_error "Nested Liquid output tags found in $include"
                failed=1
            fi
        done < <(find "_includes" -name "*.html")
    fi

    if [[ "$failed" -ne 0 ]]; then
        return 1
    fi

    log_success "Liquid template validation passed"
    return 0
}

test_giscus_comments() {
    # SCOPE: this test is static-only — it proves the config keys exist, the
    # include interpolates them, and the layouts render comments through the
    # one gated wrapper (content/comments.html). It canNOT tell
    # you whether comments actually work, because the two things that break
    # them in practice live on GitHub's side and are invisible to a build:
    #   1. the giscus GitHub App not being installed on the repo
    #   2. a data-repo-id/data-category-id belonging to a DIFFERENT repo (forks)
    # Both leave every assertion below passing while the widget renders only
    # "An error occurred: giscus is not installed on this repository".
    # The end-to-end check is `./scripts/bin/giscus-discussions doctor`, run
    # weekly by .github/workflows/giscus-digest.yml.
    log_info "Validating Giscus comments configuration and wiring (static checks only)..."

    cd "$PROJECT_ROOT"

    local config="$PROJECT_ROOT/_config.yml"
    local include="$PROJECT_ROOT/_includes/content/giscus.html"
    local failed=0

    # 1. Config key must be `giscus:` — guards against the historical `gisgus:`
    #    typo that left site.giscus nil so comments rendered nowhere.
    if grep -qE '^giscus:' "$config"; then
        log_success "_config.yml defines a top-level 'giscus:' block"
    else
        log_error "_config.yml is missing a top-level 'giscus:' block (misspelled 'gisgus:'?)"
        failed=1
    fi
    if grep -qE '^gisgus:' "$config"; then
        log_error "_config.yml still contains misspelled 'gisgus:' — layouts read 'site.giscus.*'"
        failed=1
    fi

    # 2. Required keys inside the giscus block (block-scoped extraction)
    local block
    block=$(awk '/^giscus:/{f=1;print;next} f&&/^[^[:space:]#]/{f=0} f{print}' "$config")
    local key
    for key in "enabled" "data-repo-id" "data-category-id"; do
        if printf '%s\n' "$block" | grep -qE "^[[:space:]]+${key}:"; then
            log_success "giscus block defines '${key}'"
        else
            log_error "giscus block is missing '${key}'"
            failed=1
        fi
    done

    # 3. Include interpolates config values and is not self-referential.
    if [[ -f "$include" ]]; then
        local token
        for token in "site.repository" "site.giscus.data-repo-id" "site.giscus.data-category-id" \
                     "site.giscus.data-mapping" "site.giscus.data-input-position" \
                     "site.giscus.data-theme" "site.giscus.data-lang"; do
            if grep -qF "$token" "$include"; then
                log_success "giscus include references {{ $token }}"
            else
                log_error "giscus include is missing the '$token' interpolation"
                failed=1
            fi
        done
        # Liquid evaluates tags even inside HTML comments, so a bare
        # `{% include giscus.html %}` (wrong path) would recurse and break the
        # build. Require the full content/ path wherever the include is invoked.
        if grep -qE '\{%-?[[:space:]]*include[[:space:]]+giscus\.html' "$include"; then
            log_error "giscus include contains a bare self-include 'giscus.html' (use content/giscus.html)"
            failed=1
        else
            log_success "giscus include has no recursive bare self-include"
        fi
    else
        log_error "Missing include: _includes/content/giscus.html"
        failed=1
    fi

    # 4. One gate for every comment-bearing layout (issue #574): the
    #    content/comments.html wrapper checks page.comments and
    #    site.giscus.enabled and renders the widget, and the layouts include
    #    it rather than the bare widget, so the gate cannot drift between
    #    layouts. test/test_giscus_config.rb builds each layout to prove the
    #    per-layout default (on for article/note/notebook, opt-in for
    #    recipe/book-story).
    local wrapper="$PROJECT_ROOT/_includes/content/comments.html"
    if [[ -f "$wrapper" ]] && grep -qF 'site.giscus.enabled' "$wrapper" \
        && grep -qF 'include content/giscus.html' "$wrapper"; then
        log_success "content/comments.html gates on site.giscus.enabled and renders content/giscus.html"
    else
        log_error "content/comments.html is missing, or no longer gates on site.giscus.enabled and renders content/giscus.html"
        failed=1
    fi
    local layout
    for layout in "_layouts/article.html" "_layouts/note.html" "_layouts/notebook.html" \
                  "_layouts/recipe.html" "_layouts/book-story.html"; do
        if [[ ! -f "$PROJECT_ROOT/$layout" ]]; then
            continue
        fi
        if grep -qE '\{%-?[[:space:]]*include[[:space:]]+content/comments\.html' "$PROJECT_ROOT/$layout"; then
            log_success "$layout renders comments through content/comments.html"
        else
            log_error "$layout does not render comments through content/comments.html"
            failed=1
        fi
    done
    local direct
    direct=$(grep -lE '\{%-?[[:space:]]*include[[:space:]]+content/giscus\.html' "$PROJECT_ROOT"/_layouts/*.html 2>/dev/null || true)
    if [[ -n "$direct" ]]; then
        log_error "Layouts include content/giscus.html directly, bypassing the comments gate: $direct"
        failed=1
    else
        log_success "No layout includes the giscus widget directly"
    fi

    if [[ "$failed" -ne 0 ]]; then
        return 1
    fi
    log_success "Giscus comments configuration is valid"
    return 0
}

test_giscus_config() {
    log_info "Testing the giscus attributes follow the config and every layout keeps its comments gate (issue #574)..."

    cd "$PROJECT_ROOT"

    if ! command -v ruby &>/dev/null; then
        log_warning "ruby not available for the giscus config check"
        return 0
    fi

    # Builds throwaway sites through the real layouts, so it needs the bundle
    # (same load-path caveat as test_consumer_404_gates).
    local ruby_run=(ruby)
    if ruby -e 'require "jekyll"' >/dev/null 2>&1; then
        :
    elif command -v bundle &>/dev/null && bundle exec ruby -e 'require "jekyll"' >/dev/null 2>&1; then
        ruby_run=(bundle exec ruby)
    else
        log_warning "jekyll gem not loadable; skipping the giscus config check"
        return 0
    fi

    if "${ruby_run[@]}" test/test_giscus_config.rb; then
        log_success "giscus attributes follow the config; every layout keeps its comments gate and markup"
        return 0
    else
        log_error "giscus config check failed (see above)"
        return 1
    fi
}

test_favicon_wiring() {
    log_info "Validating favicon include, head wiring, and analytics config gates..."

    cd "$PROJECT_ROOT"

    local include="$PROJECT_ROOT/_includes/core/favicon.html"
    local head="$PROJECT_ROOT/_includes/core/head.html"
    local failed=0

    # 1. Favicon include exists and emits an explicit rel=icon for the root
    #    /favicon.ico — the implicit browser probe 404s on baseurl deployments.
    #    The link is existence-gated on site.static_files (issue #536); the
    #    rendered variants are covered by test_consumer_404_gates.
    if [[ -f "$include" ]]; then
        if grep -qF 'rel="icon"' "$include" && grep -qF '"path", "/favicon.ico"' "$include"; then
            log_success "favicon include emits rel=icon for an existing /favicon.ico"
        else
            log_error "favicon include is missing the existence-gated rel=icon /favicon.ico"
            failed=1
        fi
    else
        log_error "Missing include: _includes/core/favicon.html"
        failed=1
    fi

    # 2. head.html renders the include on every page.
    if grep -qE 'include(_cached)?[[:space:]]+core/favicon\.html' "$head"; then
        log_success "head.html includes core/favicon.html"
    else
        log_error "head.html does not include core/favicon.html"
        failed=1
    fi

    # 3. The theme site carries the root favicon.ico the default points at.
    if [[ -f "$PROJECT_ROOT/favicon.ico" ]]; then
        log_success "root favicon.ico exists"
    else
        log_error "root favicon.ico is missing"
        failed=1
    fi

    # 4. GTM includes must be config-gated — a hardcoded container ID would
    #    silently enroll every consumer site into this theme's GTM container.
    local gtm
    for gtm in "_includes/analytics/google-tag-manager-head.html" "_includes/analytics/google-tag-manager-body.html"; do
        if grep -qF 'if site.google_tag_manager' "$PROJECT_ROOT/$gtm"; then
            log_success "$gtm gates on site.google_tag_manager"
        else
            log_error "$gtm is not gated on site.google_tag_manager"
            failed=1
        fi
        if grep -qE "GTM-[A-Z0-9]{6,}" "$PROJECT_ROOT/$gtm"; then
            log_error "$gtm hardcodes a GTM container ID"
            failed=1
        else
            log_success "$gtm has no hardcoded GTM container ID"
        fi
    done

    # 5. Legacy sidebar nav modes must alias to auto, not silently disable.
    if grep -qF 'searchCats' "$PROJECT_ROOT/_includes/navigation/sidebar-config.html"; then
        log_success "sidebar-config aliases legacy nav modes (tree/dynamic/searchCats)"
    else
        log_error "sidebar-config no longer aliases legacy nav modes"
        failed=1
    fi

    if [[ "$failed" -ne 0 ]]; then
        return 1
    fi
    log_success "Favicon and analytics wiring is valid"
    return 0
}

# Regression for issue #219: the reusable component-showcase include must not
# hardcode absolute demo links (e.g. /docs/, /pages/, /docs/customization/).
# Such links 404 on any consumer site that lacks those exact routes, making the
# showcase un-includable. Demo links are kept inert (href="#") instead.
test_recipe_collection() {
    log_info "Validating the cookbook/recipes collection, components, and scaler..."

    cd "$PROJECT_ROOT"
    local failed=0

    # 1. Collection is registered and its documents get a layout by default.
    if grep -qE '^  recipes:' _config.yml && grep -qE 'path: pages/_recipes' _config.yml; then
        log_success "recipes collection and its front-matter defaults are configured"
    else
        log_error "_config.yml is missing the recipes collection or its pages/_recipes defaults"
        failed=1
    fi

    # 2. Layouts and the component set exist.
    local f
    for f in _layouts/recipe.html _layouts/cookbook.html \
             _includes/components/recipe-qty.html _includes/components/recipe-temp.html \
             _includes/components/recipe-grams.html _includes/components/recipe-duration.html \
             _includes/components/recipe-meta.html _includes/components/recipe-scaler.html \
             _includes/components/recipe-ingredients.html _includes/components/recipe-steps.html \
             _includes/components/recipe-ratio.html _includes/components/recipe-nutrition.html \
             _includes/components/recipe-card.html _includes/components/recipe-index.html \
             assets/js/recipe-scaler.js _sass/components/_recipe.scss \
             _data/recipe_courses.yml _data/ingredient_densities.yml; do
        if [[ ! -f "$f" ]]; then
            log_error "Missing recipe file: $f"
            failed=1
        fi
    done
    [[ "$failed" -eq 0 ]] && log_success "All recipe layouts, components, and assets are present"

    # 3. Styles and script are actually wired into the build.
    if grep -qF '@import "components/recipe"' assets/css/main.scss; then
        log_success "main.scss imports components/recipe"
    else
        log_error "assets/css/main.scss does not import components/recipe"
        failed=1
    fi
    if grep -qF 'assets/js/recipe-scaler.js' _includes/core/head.html; then
        log_success "head.html loads the recipe scaler"
    else
        log_error "head.html does not load assets/js/recipe-scaler.js"
        failed=1
    fi
    # The scaler is a niche script: it must stay gated, not ship on every page.
    if grep -qE 'page\.layout == "recipe" or page\.recipe_tools' _includes/core/head.html; then
        log_success "recipe scaler is gated to recipe pages"
    else
        log_error "recipe scaler is loaded unconditionally — gate it on page.layout/recipe_tools"
        failed=1
    fi

    # 4. default.html must skip its intro for layouts that render their own <h1>.
    if grep -qF 'page.layout == "recipe"' _layouts/default.html && \
       grep -qF 'page.layout == "cookbook"' _layouts/default.html; then
        log_success "default.html suppresses its intro for recipe/cookbook (no duplicate H1)"
    else
        log_error "default.html would render content/intro.html on recipe/cookbook pages (duplicate H1)"
        failed=1
    fi

    # 5. Liquid `assign` writes to the GLOBAL scope even inside an include, so a
    #    helper called twice from one caller silently clobbers the caller's
    #    variables. Every recipe include therefore namespaces its own variables.
    if ruby - <<'RUBY'
prefixes = {
  'recipe-grams'       => '_rg_',  'recipe-duration'    => '_rd_',
  'recipe-qty'         => '_rq_',  'recipe-temp'        => '_rt_',
  'recipe-meta'        => '_rm_',  'recipe-scaler'      => '_rsc_',
  'recipe-ingredients' => '_ri_',  'recipe-steps'       => '_rs_',
  'recipe-ratio'       => '_rr_',  'recipe-nutrition'   => '_rn_',
  'recipe-card'        => '_rc_',  'recipe-index'       => '_rx_',
}
bad = []
prefixes.each do |name, prefix|
  path = "_includes/components/#{name}.html"
  next unless File.exist?(path)
  File.read(path).scan(/\{%-?\s*(?:assign|capture)\s+(\w+)/) do |(var)|
    bad << "#{path}: #{var} (expected #{prefix}*)" unless var.start_with?(prefix)
  end
end
if bad.empty?
  true
else
  warn "  Un-namespaced Liquid variables leak into the caller's scope:"
  bad.each { |b| warn "    #{b}" }
  exit 1
end
RUBY
    then
        log_success "Recipe includes namespace their Liquid variables (no global-scope leaks)"
    else
        log_error "A recipe include assigns an un-namespaced Liquid variable"
        failed=1
    fi

    # 6. The build-time unit table (ratio percentages) and the runtime one
    #    (live conversion) must agree, or a converted recipe silently disagrees
    #    with its own ratio table.
    local factor
    for factor in 236.588 28.3495 453.592 4.92892 14.7868 29.5735 473.176 946.353; do
        if grep -qF "$factor" _includes/components/recipe-grams.html && \
           grep -qF "$factor" assets/js/recipe-scaler.js; then
            :
        else
            log_error "Unit factor $factor is missing from recipe-grams.html or recipe-scaler.js (tables must match)"
            failed=1
        fi
    done
    [[ "$failed" -eq 0 ]] && log_success "Build-time and runtime unit tables agree"

    # 7. Demo recipes parse and carry the keys the layout renders.
    if ruby - <<'RUBY'
require 'yaml'
require 'date'
files = Dir['pages/_recipes/*.md']
abort 'no demo recipes found' if files.empty?
problems = []
files.each do |path|
  raw = File.read(path)
  fm = raw[/\A---\s*\n(.*?)\n---\s*\n/m, 1]
  (problems << "#{path}: no front matter"; next) unless fm
  data = begin
    YAML.safe_load(fm, permitted_classes: [Date, Time], aliases: true)
  rescue => e
    problems << "#{path}: #{e.class}: #{e.message}"
    next
  end
  problems << "#{path}: missing title" unless data['title'].is_a?(String)
  next if data['layout'] == 'cookbook'
  %w[ingredients steps].each do |key|
    problems << "#{path}: #{key} must be a non-empty list" unless data[key].is_a?(Array) && !data[key].empty?
  end
  problems << "#{path}: yield.amount must be a number" unless data.dig('yield', 'amount').is_a?(Numeric)
end
if problems.empty?
  true
else
  problems.each { |p| warn "    #{p}" }
  exit 1
end
RUBY
    then
        log_success "Demo recipes parse and carry title/yield/ingredients/steps"
    else
        log_error "A demo recipe under pages/_recipes/ is malformed"
        failed=1
    fi

    if [[ "$failed" -ne 0 ]]; then
        return 1
    fi
    log_success "Cookbook/recipes collection is valid"
    return 0
}

test_showcase_demo_links() {
    log_info "Checking component-showcase for hardcoded absolute demo links..."

    cd "$PROJECT_ROOT"

    local showcase="_includes/components/component-showcase.html"

    if [[ ! -f "$showcase" ]]; then
        log_warning "component-showcase include not found; skipping"
        return 0
    fi

    # Any anchor whose href begins with a site-absolute path ("/...") is a
    # consumer-404 hazard. The home/breadcrumb root and the demo list-group
    # entries must use inert href="#" links instead.
    local offenders
    offenders=$(grep -nE 'href="/' "$showcase" || true)

    if [[ -n "$offenders" ]]; then
        log_error "component-showcase.html contains hardcoded absolute demo links (404 hazard for consumers):"
        echo "$offenders"
        return 1
    fi

    log_success "component-showcase has no hardcoded absolute demo links"
    return 0
}

test_sass_compilation() {
    log_info "Testing Sass compilation..."
    
    cd "$PROJECT_ROOT"
    
    if [[ -d "_sass" ]]; then
        if command -v sass &>/dev/null; then
            find "_sass" -name "*.scss" | while read -r sass_file; do
                if sass --check "$sass_file" &>/dev/null; then
                    log_success "Sass file valid: $(basename "$sass_file")"
                else
                    log_error "Sass syntax error in: $sass_file"
                    return 1
                fi
            done
        else
            log_warning "Sass not available for compilation test"
        fi
    fi
    
    return 0
}

# Pins the layout allowlist in _includes/navigation/sidebar-config.html against
# the real layout inheritance graph (issue #373).
#
# The offcanvas panels #bdSidebar and #tocContents are emitted by
# _layouts/default.html alone, but their toggles live in core/header.html and
# core/footer-fabs.html, which _layouts/root.html includes on EVERY layout. The
# gate is therefore a hard-coded list of layouts whose `layout:` chain reaches
# default — and Liquid has no way to resolve that chain itself.
#
# A hard-coded list rots silently: the previous denylist in footer-fabs.html had
# already fallen behind (404 and book-* were missing), shipping FABs that
# controlled nothing. This walks the front matter of every _layouts/*.html,
# resolves each chain, and fails if reality and the list disagree in either
# direction.
test_developer_doc_banners_are_liquid() {
    log_info "Testing developer doc banners are Liquid, not HTML, comments (issue #375)..."

    cd "$PROJECT_ROOT"

    if ! command -v python3 &>/dev/null; then
        log_warning "python3 not available for the doc-banner check"
        return 0
    fi

    if python3 - <<'PYEOF'
import re, sys, glob

# Jekyll copies HTML comments into every rendered page; Liquid comments are
# stripped at build time. Developer banners (file paths, dependency lists,
# design rationale) have no runtime value, and _includes render once per call
# site -- a banner inside a card component rendered 1100 times on an author
# page shipped 1100 copies. Measured before the fix: 47,898 comment bytes on
# an average page, 21.7% of the delivered HTML across a 415-page build.
#
# The ONLY comments allowed to stay HTML are the boundary markers inside
# Google's own copy-paste snippets, kept verbatim so those blocks stay
# diffable against upstream. They are matched exactly: prose that merely
# mentions GTM is a developer note like any other.
ALLOWED = set([
    "Global site tag (gtag.js) - Google Analytics",
    "Google Tag Manager (noscript)",
    "End Google Tag Manager (noscript)",
    "Google Tag Manager",
    "End Google Tag Manager",
    ])

# A comment inside <script>/<style>/<pre>/<textarea>/{% raw %} is not a banner:
# it is JS, CSS or shown-literally sample markup. Comments are blanked before
# these spans are located, so a banner that merely *mentions* "<style>" cannot
# open a span that hides the comments below it.
GUARD = re.compile(
    r"<script\b.*?</script>|<style\b.*?</style>|<pre\b.*?</pre>"
    r"|<textarea\b.*?</textarea>|{%-?\s*raw\s*-?%}.*?{%-?\s*endraw\s*-?%}",
    re.S | re.I)

offenders = []
for path in sorted(glob.glob("_includes/**/*.html", recursive=True) +
                   glob.glob("_layouts/**/*.html", recursive=True)):
    with open(path, encoding="utf-8", errors="replace") as fh:
        text = fh.read()
    blanked = re.sub(r"<!--.*?-->", lambda m: " " * len(m.group(0)), text, flags=re.S)
    spans = [m.span() for m in GUARD.finditer(blanked)]
    for m in re.finditer(r"<!--(.*?)-->", text, re.S):
        a, b = m.span()
        if any(a >= x and b <= y for x, y in spans):
            continue
        if m.group(1).strip() in ALLOWED:
            continue
        line = text.count("\n", 0, a) + 1
        first = m.group(1).strip().splitlines()[0][:60] if m.group(1).strip() else "(empty)"
        offenders.append(f"{path}:{line}: {first}")

if offenders:
    print("::error::HTML comments in theme includes/layouts ship to every visitor.")
    print("Use {% comment %} ... {% endcomment %} so Jekyll strips them at build time.")
    for o in offenders[:40]:
        print(f"  {o}")
    if len(offenders) > 40:
        print(f"  ... and {len(offenders) - 40} more")
    sys.exit(1)

print("OK: no developer doc banners ship as HTML comments")
sys.exit(0)
PYEOF
    then
        log_success "No developer doc banners ship as HTML comments"
        return 0
    else
        log_error "Developer doc banners are shipping as HTML comments (see above)"
        return 1
    fi
}

test_theme_color_fallback_without_config() {
    log_info "Testing theme-color is emitted with no favicon/theme_color config (issue #281)..."

    cd "$PROJECT_ROOT"

    if ! command -v ruby &>/dev/null; then
        log_warning "ruby not available for the theme-color fallback check"
        return 0
    fi

    # liquid is a BUNDLED gem, not stdlib. Every other ruby call in this file
    # requires only 'yaml', which is always on the default load path, so this
    # is the first test here that needs the bundle -- and CI runs
    # ./scripts/bin/test without `bundle exec`, where setup-ruby's
    # bundler-cache puts gems under vendor/bundle and off the default path.
    # A bare `ruby -e "require \'liquid\'"` raises LoadError there.
    local ruby_run=(ruby)
    if ruby -e 'require "liquid"' >/dev/null 2>&1; then
        :
    elif command -v bundle &>/dev/null && bundle exec ruby -e 'require "liquid"' >/dev/null 2>&1; then
        ruby_run=(bundle exec ruby)
    else
        # Not reachable either way: skip rather than fail. A guard that goes red
        # because a gem is not on the load path is testing the environment, not
        # favicon.html.
        log_warning "liquid gem not loadable; skipping the theme-color fallback check"
        return 0
    fi

    # The case this guard exists for is NOT this repo. A remote_theme consumer
    # does not inherit the theme's _config.yml (remote-theme-checklist.md), so
    # the previous config-gated tag emitted NOTHING on exactly the sites the
    # include exists to serve. Rendering the include against an EMPTY site is
    # the only way to reproduce that from here -- a served-page test always
    # runs with this repo's own config, where the tag was present but wrong.
    if "${ruby_run[@]}" -e '
      require "liquid"

      module StubFilters
        def relative_url(input); input.to_s; end
      end
      Liquid::Template.register_filter(StubFilters)

      src = File.read("_includes/core/favicon.html")
      out = Liquid::Template.parse(src).render!("site" => {})

      metas = out.scan(/<meta name="theme-color"[^>]*>/)
      fail = []

      fail << "no theme-color emitted with an empty site config" if metas.empty?

      light = metas.grep(/prefers-color-scheme: light/)
      dark  = metas.grep(/prefers-color-scheme: dark/)
      fail << "expected one light-scheme tag, got #{light.size}" if light.size != 1
      fail << "expected one dark-scheme tag,  got #{dark.size}"  if dark.size != 1

      # The accent must never be the fallback: that was the original defect.
      fail << "fallback advertises the brand accent #007bff" if out.include?("#007bff")

      if fail.empty?
        puts "OK: empty config emits #{metas.size} theme-color tags"
        metas.each { |m| puts "  #{m}" }
        exit 0
      else
        puts "::error::theme-color fallback is wrong for a remote_theme consumer"
        fail.each { |f| puts "  #{f}" }
        puts "  rendered: #{metas.inspect}"
        exit 1
      end
    '
    then
        log_success "theme-color falls back correctly with no config"
        return 0
    else
        log_error "theme-color fallback check failed (see above)"
        return 1
    fi
}

test_consumer_404_gates() {
    log_info "Testing favicon + tag-badge links are existence-gated for consumers (issues #536, #537)..."

    cd "$PROJECT_ROOT"

    if ! command -v ruby &>/dev/null; then
        log_warning "ruby not available for the consumer 404-gate check"
        return 0
    fi

    # Builds throwaway consumer sites with the real Jekyll, so it needs the
    # bundle (same load-path caveat as test_theme_color_fallback_without_config).
    local ruby_run=(ruby)
    if ruby -e 'require "jekyll"' >/dev/null 2>&1; then
        :
    elif command -v bundle &>/dev/null && bundle exec ruby -e 'require "jekyll"' >/dev/null 2>&1; then
        ruby_run=(bundle exec ruby)
    else
        log_warning "jekyll gem not loadable; skipping the consumer 404-gate check"
        return 0
    fi

    if "${ruby_run[@]}" test/test_consumer_404_gates.rb; then
        log_success "favicon and tag-badge links only point at files/pages that exist"
        return 0
    else
        log_error "consumer 404-gate check failed (see above)"
        return 1
    fi
}

test_page_feedback_template() {
    log_info "Testing the page-feedback no-JS links honour page_feedback.issue_template (issue #636)..."

    cd "$PROJECT_ROOT"

    if ! command -v ruby &>/dev/null; then
        log_warning "ruby not available for the page-feedback template check"
        return 0
    fi

    # Builds throwaway consumer sites with the real Jekyll, so it needs the
    # bundle (same load-path caveat as test_consumer_404_gates).
    local ruby_run=(ruby)
    if ruby -e 'require "jekyll"' >/dev/null 2>&1; then
        :
    elif command -v bundle &>/dev/null && bundle exec ruby -e 'require "jekyll"' >/dev/null 2>&1; then
        ruby_run=(bundle exec ruby)
    else
        log_warning "jekyll gem not loadable; skipping the page-feedback template check"
        return 0
    fi

    if "${ruby_run[@]}" test/test_page_feedback_template.rb; then
        log_success "FAB, intro and 404 feedback links open the configured issue form"
        return 0
    else
        log_error "page-feedback template check failed (see above)"
        return 1
    fi
}

test_fleet_assist_gate() {
    log_info "Testing the fleet page bridge is opt-in, development-only and mounted once (ZER0-089)..."

    cd "$PROJECT_ROOT"

    if ! command -v ruby &>/dev/null; then
        log_warning "ruby not available for the fleet-assist gate check"
        return 0
    fi

    # Builds throwaway consumer sites with the real Jekyll, so it needs the
    # bundle (same load-path caveat as test_consumer_404_gates).
    local ruby_run=(ruby)
    if ruby -e 'require "jekyll"' >/dev/null 2>&1; then
        :
    elif command -v bundle &>/dev/null && bundle exec ruby -e 'require "jekyll"' >/dev/null 2>&1; then
        ruby_run=(bundle exec ruby)
    else
        log_warning "jekyll gem not loadable; skipping the fleet-assist gate check"
        return 0
    fi

    if "${ruby_run[@]}" test/test_fleet_assist_gate.rb; then
        log_success "<fleet-assist> renders only when enabled outside production (or deployed), from one mount"
        return 0
    else
        log_error "fleet-assist gate check failed (see above)"
        return 1
    fi
}

test_cookie_consent_gate() {
    log_info "Testing the cookie-consent banner renders only when a tracker needs consent (issue #566)..."

    cd "$PROJECT_ROOT"

    if ! command -v ruby &>/dev/null; then
        log_warning "ruby not available for the cookie-consent gate check"
        return 0
    fi

    # Builds throwaway sites through the real root layout, so it needs the
    # bundle (same load-path caveat as test_consumer_404_gates).
    local ruby_run=(ruby)
    if ruby -e 'require "jekyll"' >/dev/null 2>&1; then
        :
    elif command -v bundle &>/dev/null && bundle exec ruby -e 'require "jekyll"' >/dev/null 2>&1; then
        ruby_run=(bundle exec ruby)
    else
        log_warning "jekyll gem not loadable; skipping the cookie-consent gate check"
        return 0
    fi

    if "${ruby_run[@]}" test/test_cookie_consent_gate.rb; then
        log_success "cookie-consent banner, modal and footer button follow the tracker config"
        return 0
    else
        log_error "cookie-consent gate check failed (see above)"
        return 1
    fi
}

test_source_links() {
    log_info "Testing GitHub source links name the file that generated the page (issue #538)..."

    cd "$PROJECT_ROOT"

    if ! command -v ruby &>/dev/null; then
        log_warning "ruby not available for the source-link check"
        return 0
    fi

    # Builds throwaway paginated sites through the real default layout, so it
    # needs jekyll and jekyll-paginate from the bundle (same load-path caveat
    # as test_consumer_404_gates).
    local ruby_run=(ruby)
    local probe='require "jekyll"; require "jekyll-paginate"'
    if ruby -e "$probe" >/dev/null 2>&1; then
        :
    elif command -v bundle &>/dev/null && bundle exec ruby -e "$probe" >/dev/null 2>&1; then
        ruby_run=(bundle exec ruby)
    else
        log_warning "jekyll / jekyll-paginate not loadable; skipping the source-link check"
        return 0
    fi

    if "${ruby_run[@]}" test/test_source_links.rb; then
        log_success "source links point at the template on pager pages and keep the collections_dir prefix"
        return 0
    else
        log_error "source-link check failed (see above)"
        return 1
    fi
}

test_newsletter_gate() {
    log_info "Testing the footer newsletter form renders only with a configured provider (issue #554)..."

    cd "$PROJECT_ROOT"

    if ! command -v ruby &>/dev/null; then
        log_warning "ruby not available for the newsletter gate check"
        return 0
    fi

    # Builds throwaway sites through the real footer include, so it needs the
    # bundle (same load-path caveat as test_consumer_404_gates).
    local ruby_run=(ruby)
    if ruby -e 'require "jekyll"' >/dev/null 2>&1; then
        :
    elif command -v bundle &>/dev/null && bundle exec ruby -e 'require "jekyll"' >/dev/null 2>&1; then
        ruby_run=(bundle exec ruby)
    else
        log_warning "jekyll gem not loadable; skipping the newsletter gate check"
        return 0
    fi

    if "${ruby_run[@]}" test/test_newsletter_gate.rb; then
        log_success "footer newsletter form follows the newsletter config"
        return 0
    else
        log_error "newsletter gate check failed (see above)"
        return 1
    fi
}

test_section_topic_limits() {
    log_info "Testing section topic pills/sidebar rank by post count and honour their caps (issue #656)..."

    cd "$PROJECT_ROOT"

    if ! command -v ruby &>/dev/null; then
        log_warning "ruby not available for the section topic limits check"
        return 0
    fi

    # Builds throwaway sites through the real section layout, so it needs the
    # bundle (same load-path caveat as test_newsletter_gate).
    local ruby_run=(ruby)
    if ruby -e 'require "jekyll"' >/dev/null 2>&1; then
        :
    elif command -v bundle &>/dev/null && bundle exec ruby -e 'require "jekyll"' >/dev/null 2>&1; then
        ruby_run=(bundle exec ruby)
    else
        log_warning "jekyll gem not loadable; skipping the section topic limits check"
        return 0
    fi

    if "${ruby_run[@]}" test/test_section_topic_limits.rb; then
        log_success "section topic controls rank by post count and follow section_topics / topics_limit"
        return 0
    else
        log_error "section topic limits check failed (see above)"
        return 1
    fi
}

test_social_preview_image() {
    log_info "Testing SVG covers share a raster og:image/twitter:image (issue #696)..."

    cd "$PROJECT_ROOT"

    if ! command -v ruby &>/dev/null; then
        log_warning "ruby not available for the social preview image check"
        return 0
    fi

    # Builds fixture sites through jekyll-seo-tag and content/seo.html, so it
    # needs the bundle (same load-path caveat as test_newsletter_gate).
    local ruby_run=(ruby)
    if ruby -e 'require "jekyll"; require "jekyll-seo-tag"' >/dev/null 2>&1; then
        :
    elif command -v bundle &>/dev/null && bundle exec ruby -e 'require "jekyll"; require "jekyll-seo-tag"' >/dev/null 2>&1; then
        ruby_run=(bundle exec ruby)
    else
        log_warning "jekyll/jekyll-seo-tag not loadable; skipping the social preview image check"
        return 0
    fi

    if "${ruby_run[@]}" test/test_social_preview_image.rb; then
        log_success "SVG covers share a raster companion; raster covers and page.image are unchanged"
        return 0
    else
        log_error "social preview image check failed (see above)"
        return 1
    fi
}

test_build_overlay_recipe() {
    log_info "Testing the documented safe-mode build overlay is Pages-faithful (issue #565)..."

    cd "$PROJECT_ROOT"

    # Runs the recipe from pages/_docs/deployment/build-overlay.md verbatim
    # against a throwaway consumer; skips itself when git/rsync/bundle are absent.
    if bash test/test_build_overlay_recipe.sh; then
        log_success "build-overlay recipe delivers only what remote_theme delivers"
        return 0
    else
        log_error "build-overlay recipe check failed (see above)"
        return 1
    fi
}

test_content_liquid_is_raw_protected() {
    log_info "Testing Liquid shown as code in content is raw-protected..."

    cd "$PROJECT_ROOT"

    if ! command -v python3 &>/dev/null; then
        log_warning "python3 not available for the raw-protection check"
        return 0
    fi

    if python3 - <<'PYEOF'
import re, sys, glob

# Liquid runs BEFORE Markdown, so backticks and fences do not protect a tag --
# they only change how its OUTPUT is displayed. An `include` or a content tag
# written as documentation is therefore executed, and the include's rendering
# is dumped into the page where the example should be.
#
# Measured before the fix: the CHANGELOG page carried a second full copy of
# <head> in its body (Bootstrap CSS, icons and X-UA-Compatible all twice, and
# the GTM snippet on a production build), and the "Layout Variables" table in
# the layouts doc rendered its own page title instead of the variable names,
# 196 KB of leaked layout output and no usable documentation.
#
# Scope is the human-maintained content only. fr/** and _data/i18n/** are
# generated by scripts/translate.rb from these files; they inherit the fix on
# the next translation run and must not be hand-edited.
SOURCES = sorted(set(glob.glob("pages/**/*.md", recursive=True) + glob.glob("*.md")))

# Tags that INJECT foreign output. Control flow ({% if %}, {% for %}) renders
# nothing by itself, so an unprotected one is untidy rather than broken.
INJECTS = re.compile(r"{%-?\s*(?:include|include_relative|include_cached)\b"
                     r"|{{-?\s*content\s*-?}}")
SPANS = dict(
    raw=re.compile(r"{%-?\s*raw\s*-?%}.*?{%-?\s*endraw\s*-?%}", re.S),
    comment=re.compile(r"{%-?\s*comment\s*-?%}.*?{%-?\s*endcomment\s*-?%}", re.S),
    fence=re.compile(r"^```.*?^```", re.S | re.M),
    span=re.compile(r"`[^`\n]+`"),
    )

offenders = []
for path in SOURCES:
    with open(path, encoding="utf-8", errors="replace") as fh:
        text = fh.read()
    # Already escaped, or swallowed by a Liquid comment: nothing renders.
    inert = ([m.span() for m in SPANS["raw"].finditer(text)] +
             [m.span() for m in SPANS["comment"].finditer(text)])
    # Presented AS code, so it is meant to be read, not run.
    shown = ([m.span() for m in SPANS["fence"].finditer(text)] +
             [m.span() for m in SPANS["span"].finditer(text)])
    for m in INJECTS.finditer(text):
        a = m.start()
        if any(x <= a < y for x, y in inert):
            continue
        # Outside a code region it is a deliberate component embed -- that is
        # how pages/_about/settings/*.md and pages/_about/stats.md work.
        if not any(x <= a < y for x, y in shown):
            continue
        line = text.count("\n", 0, a) + 1
        offenders.append(f"{path}:{line}: {m.group(0)}")

if offenders:
    print("::error::Liquid shown as code in content is executed, not displayed.")
    print("Wrap it in a Liquid raw block; Markdown backticks do not escape Liquid.")
    for o in offenders:
        print(f"  {o}")
    sys.exit(1)

print("OK: Liquid shown as code in content is raw-protected")
sys.exit(0)
PYEOF
    then
        log_success "Liquid shown as code in content is raw-protected"
        return 0
    else
        log_error "Content leaks executed Liquid into the rendered page (see above)"
        return 1
    fi
}

test_background_image_include_contract() {
    log_info "Testing components/background-image.html announces backgrounds correctly (issue #401)..."

    cd "$PROJECT_ROOT"

    if [[ ! -f "_includes/components/background-image.html" ]]; then
        log_error "components/background-image.html is missing"
        return 1
    fi

    if ! command -v ruby &>/dev/null; then
        log_warning "ruby not available for the background-image contract check"
        return 0
    fi

    # liquid is a bundled gem -- see test_theme_color_fallback_without_config
    # for why this probes rather than assuming a load path.
    local ruby_run=(ruby)
    if ruby -e 'require "liquid"' >/dev/null 2>&1; then
        :
    elif command -v bundle &>/dev/null && bundle exec ruby -e 'require "liquid"' >/dev/null 2>&1; then
        ruby_run=(bundle exec ruby)
    else
        log_warning "liquid gem not loadable; skipping the background-image contract check"
        return 0
    fi

    if "${ruby_run[@]}" -e '
      require "liquid"
      module StubFilters
        def relative_url(input); input.to_s; end
      end
      Liquid::Template.register_filter(StubFilters)

      tpl  = Liquid::Template.parse(File.read("_includes/components/background-image.html"))
      site = {"preview_images" => {"assets_prefix" => "/assets", "auto_prefix" => true}}
      render = lambda { |inc| tpl.render!("site" => site, "include" => inc).strip }
      fail = []

      # --- real-image branch: a graphic WITH a name -------------------------
      real = render.call({"src" => "/images/previews/x.png", "alt" => "A cover"})
      fail << "real branch has no role=img: #{real}"        unless real.include?(%q{role="img"})
      fail << "real branch has no aria-label: #{real}"      unless real =~ /aria-label="A cover"/
      fail << "real branch is aria-hidden: #{real}"         if real.include?("aria-hidden")

      # The label must be escaped -- it is author text landing in an attribute.
      esc = render.call({"src" => "/images/x.png", "alt" => %q{Tom & "Jerry" <b>}})
      fail << "aria-label is not escaped: #{esc}" unless esc.include?("&amp;") && esc.include?("&quot;") && esc.include?("&lt;")

      # --- decorative branch: hidden, and NEITHER role NOR label ------------
      # Both halves matter: aria-hidden together with role="img" announces a
      # graphic and then hides it, which is worse than either alone.
      [["no src", {}],
       ["src but no alt", {"src" => "/images/x.png"}],
       ["forced", {"src" => "/images/x.png", "alt" => "A cover", "decorative" => true}]].each do |name, inc|
        out = render.call(inc)
        fail << "decorative (#{name}) is not aria-hidden: #{out}" unless out.include?(%q{aria-hidden="true"})
        fail << "decorative (#{name}) still has role=img: #{out}" if out.include?(%q{role="img"})
        fail << "decorative (#{name}) still has aria-label: #{out}" if out.include?("aria-label")
      end

      # --- path convention, same three cases as preview-image.html ----------
      bare = render.call({"src" => "/images/previews/x.png", "alt" => "a"})
      pref = render.call({"src" => "/assets/images/previews/x.png", "alt" => "a"})
      ext  = render.call({"src" => "https://example.com/x.png", "alt" => "a"})
      fail << "bare path not prefixed: #{bare}"     unless bare.include?("/assets/images/previews/x.png")
      fail << "prefixed path doubled: #{pref}"      if pref.include?("/assets/assets")
      fail << "external URL rewritten: #{ext}"      unless ext.include?("https://example.com/x.png")

      if fail.empty?
        puts "OK: background-image.html honours both branches, escaping and the path convention"
        exit 0
      else
        puts "::error::components/background-image.html breaks its accessibility contract"
        fail.each { |f| puts "  #{f}" }
        exit 1
      end
    '
    then
        log_success "background-image.html announces backgrounds correctly"
        return 0
    else
        log_error "background-image.html contract check failed (see above)"
        return 1
    fi
}

test_preview_path_join() {
    log_info "Testing preview paths without a leading slash resolve under assets_prefix..."

    cd "$PROJECT_ROOT"

    if ! command -v ruby &>/dev/null; then
        log_warning "ruby not available for the preview path-join check"
        return 0
    fi

    local ruby_run=(ruby)
    if ruby -e 'require "liquid"' >/dev/null 2>&1; then
        :
    elif command -v bundle &>/dev/null && bundle exec ruby -e 'require "liquid"' >/dev/null 2>&1; then
        ruby_run=(bundle exec ruby)
    else
        log_warning "liquid gem not loadable; skipping the preview path-join check"
        return 0
    fi

    # `preview: images/previews/x.webp` (no leading slash) is used by 165
    # it-journey content files. The includes appended it straight onto
    # assets_prefix, producing /assetsimages/previews/x.webp -- a 404 for the
    # hero background and og:image. Every include that joins paths must
    # normalise first.
    if "${ruby_run[@]}" -e '
      require "liquid"
      module StubFilters
        def relative_url(input); s = input.to_s; s.start_with?("/") || s.include?("://") ? s : "/" + s; end
        def absolute_url(input); s = input.to_s; s.include?("://") ? s : "https://example.test" + (s.start_with?("/") ? s : "/" + s); end
      end
      Liquid::Template.register_filter(StubFilters)
      site = {"preview_images" => {"assets_prefix" => "/assets", "auto_prefix" => true}}
      fail = []

      cases = {
        "images/previews/x.webp"         => "/assets/images/previews/x.webp",
        "/images/previews/x.webp"        => "/assets/images/previews/x.webp",
        "assets/images/previews/x.webp"  => "/assets/images/previews/x.webp",
        "/assets/images/previews/x.webp" => "/assets/images/previews/x.webp",
        "https://cdn.test/x.webp"        => "https://cdn.test/x.webp",
      }

      pi = Liquid::Template.parse(File.read("_includes/components/preview-image.html"))
      bg = Liquid::Template.parse(File.read("_includes/components/background-image.html"))
      seo = Liquid::Template.parse(File.read("_includes/content/seo.html"))
      cases.each do |src, want|
        out = pi.render!("site" => site, "include" => {"src" => src, "alt" => "a"})
        fail << "preview-image #{src.inspect}: #{out[/src="[^"]*"/]}" unless out.include?(%Q{src="#{want}"})
        out = bg.render!("site" => site, "include" => {"src" => src, "alt" => "a"})
        fail << "background-image #{src.inspect}: #{out[/url\([^)]*\)/]}" unless out.include?("url(\u0027#{want}\u0027)")
        want_abs = want.include?("://") ? want : "https://example.test" + want
        out = seo.render!("site" => site, "page" => {"preview" => src})
        fail << "seo og:image #{src.inspect}: #{out[/og:image" content="[^"]*"/]}" unless out.include?(%Q{og:image" content="#{want_abs}"})
      end

      # width/height are emitted only when passed.
      plain = pi.render!("site" => site, "include" => {"src" => "/images/x.png"})
      sized = pi.render!("site" => site, "include" => {"src" => "/images/x.png", "width" => "1536", "height" => "1024"})
      fail << "width/height emitted without being passed" if plain =~ /\s(width|height)=/
      fail << "width/height missing when passed: #{sized}" unless sized.include?(%q{width="1536"}) && sized.include?(%q{height="1024"})

      if fail.empty?
        puts "OK: preview-image, background-image and seo join preview paths safely"
        exit 0
      else
        puts "::error::preview path joining is broken"
        fail.each { |f| puts "  #{f}" }
        exit 1
      end
    '
    then
        log_success "preview paths resolve under assets_prefix with or without a leading slash"
        return 0
    else
        log_error "preview path-join check failed (see above)"
        return 1
    fi
}

test_attribute_whitespace_in_markup() {
    log_info "Testing every include/layout renders separated attributes (issue #465)..."

    cd "$PROJECT_ROOT"

    if ! command -v python3 &>/dev/null; then
        log_warning "python3 not available for the attribute-whitespace check"
        return 0
    fi

    if python3 - <<'PYEOF'
import re, sys, glob

# The fleet-wide half of the navbar guard above. That one renders ONE include
# through real Liquid; this one models the whitespace-trim rules over every
# include and layout, so the same defect cannot reappear elsewhere -- it found
# a second live instance (a literal missing space in
# components/theme-preview-gallery.html) the day it was written. It needs no
# gems, so unlike the Liquid check it never skips.
#
# The defect: {%- ... -%} strips ALL adjacent whitespace, including the
# newlines that separate HTML attributes written one per line. A conditional
# attribute written as
#
#     aria-label="{{ link.title }}"
#     {%- if link.url == page.url -%} aria-current="page"{%- endif -%}
#     title="{{ link.title }}"
#
# renders as aria-label="News"aria-current="page"title="News" -- the parse
# error HTML Standard 13.2.5.32 names `missing-whitespace-between-attributes`.
#
# This models the RENDER rather than grepping the source, because the SAFE form
# of the same construct -- {%- if x %} attr="v"{% endif %}, with the separating
# space inside the tag body -- is textually almost identical to the broken one
# and no source-level regex tells them apart (components/card-grid.html uses
# the safe form). Every Liquid tag contributes nothing, every {{ output }}
# contributes one space-free token, and the trim markers are applied to the
# adjacent literal text exactly as Liquid applies them. Whatever is glued in
# that render is glued in the delivered page.
TOKEN = re.compile(r"\{\{-?.*?-?\}\}|\{%-?.*?-?%\}", re.S)
# A quoted attribute value immediately followed by another attribute name.
GLUE = re.compile(r'="[^"\n]*"[A-Za-z_:][A-Za-z0-9_:.\-]*\s*=')


def render(text):
    out, strip_next, pos = [], False, 0
    for m in TOKEN.finditer(text):
        lit, tag, pos = text[pos:m.start()], m.group(0), m.end()
        if strip_next:
            lit = lit.lstrip()
        if tag.startswith(("{{-", "{%-")):
            lit = lit.rstrip()
        out.append(lit)
        if tag.startswith("{{"):
            out.append("X")
        strip_next = tag.endswith(("-}}", "-%}"))
    lit = text[pos:]
    out.append(lit.lstrip() if strip_next else lit)
    return "".join(out)


offenders = []
for path in sorted(glob.glob("_includes/**/*.html", recursive=True) +
                   glob.glob("_layouts/**/*.html", recursive=True)):
    with open(path, encoding="utf-8", errors="replace") as fh:
        rendered = render(fh.read())
    for m in GLUE.finditer(rendered):
        line = rendered.count("\n", 0, m.start()) + 1
        offenders.append(f"{path}: (rendered line {line}) {m.group(0)}")

if offenders:
    print("::error::HTML attributes render with no separating whitespace.")
    print("Drop the trim markers around a conditional attribute, or move the")
    print('separating space inside the tag body: {% if x %} attr="v"{% endif %}')
    for o in offenders:
        print(f"  {o}")
    sys.exit(1)

print("OK: every rendered HTML attribute is whitespace-separated")
sys.exit(0)
PYEOF
    then
        log_success "Every include/layout renders whitespace-separated attributes"
        return 0
    else
        log_error "Liquid whitespace-trim glues HTML attributes together (see above)"
        return 1
    fi
}

test_navbar_attribute_whitespace() {
    log_info "Testing navbar attribute whitespace (issue #465)..."

    cd "$PROJECT_ROOT"

    if [[ ! -f "_includes/navigation/navbar.html" ]]; then
        log_error "navigation/navbar.html is missing"
        return 1
    fi

    if ! command -v ruby &>/dev/null; then
        log_warning "ruby not available for the navbar attribute-whitespace check"
        return 0
    fi

    # liquid is a bundled gem -- see test_theme_color_fallback_without_config
    # for why this probes rather than assuming a load path.
    local ruby_run=(ruby)
    if ruby -e 'require "liquid"' >/dev/null 2>&1; then
        :
    elif command -v bundle &>/dev/null && bundle exec ruby -e 'require "liquid"' >/dev/null 2>&1; then
        ruby_run=(bundle exec ruby)
    else
        log_warning "liquid gem not loadable; skipping the navbar attribute-whitespace check"
        return 0
    fi

    # Renders the real include through Liquid rather than slicing it by line
    # number, so the guard survives edits that move the anchors around. Both
    # aria-current branches are exercised: two of the four sites used to glue
    # aria-label to title on EVERY page, not just the current one.
    if "${ruby_run[@]}" -e '
      require "liquid"

      module StubFilters
        def relative_url(input); input.to_s; end
        def slugify(input); input.to_s.downcase.gsub(/[^a-z0-9]+/, "-"); end
      end
      Liquid::Template.register_filter(StubFilters)

      # navbar.html opens with an include for the ui.* strings. Standalone
      # Liquid has no Jekyll include resolver, and every ui.* read in the file
      # carries a default:, so a no-op include still renders the real markup.
      class NoopInclude < Liquid::Tag
        def render(_ctx); ""; end
      end
      Liquid::Template.register_tag("include", NoopInclude)

      tpl = Liquid::Template.parse(File.read("_includes/navigation/navbar.html"))

      nav = [
        {"title" => "News", "url" => "/news/",
         "children" => [{"title" => "The Newsroom", "url" => "/newsroom/"}]},
        {"title" => "About", "url" => "/about/"}
      ]
      collections = [{"label" => "docs", "docs" => [1]}, {"label" => "pages", "docs" => [1]}]

      data_site = {"default_icon" => "bi", "collections" => [],
                   "data" => {"navigation" => {"main" => nav}}}
      coll_site = {"default_icon" => "bi", "collections" => collections,
                   "data" => {"navigation" => {"main" => []}}}

      # A quoted attribute value immediately followed by another attribute
      # name -- the WHATWG missing-whitespace-between-attributes parse error.
      glued = /="[^"]*"[A-Za-z-]+=/

      cases = [
        ["data-nav, parent current", data_site, {"url" => "/news/"},     %q{href="/news/"}],
        ["data-nav, child current",  data_site, {"url" => "/newsroom/"}, %q{href="/newsroom/"}],
        ["data-nav, none current",   data_site, {"url" => "/elsewhere/"}, nil],
        ["collection nav, current",  coll_site, {"url" => "/x/", "collection" => "docs"}, %q{href="/docs/"}],
        ["collection nav, none",     coll_site, {"url" => "/x/", "collection" => "blog"}, nil]
      ]

      fail = []
      cases.each do |name, site, page, current_href|
        out = tpl.render!("site" => site, "page" => page)
        anchors = out.scan(/<a\s[^>]*>/m)
        fail << "#{name}: rendered no anchors" if anchors.empty?

        anchors.each do |a|
          fail << "#{name}: glued attributes -- #{a.gsub(/\s*\n\s*/, " ")}" if a =~ glued
        end

        # Spacing must be fixed without dropping the aria-current announcement.
        marked = anchors.select { |a| a.include?(%q{aria-current="page"}) }
        if current_href
          if marked.empty?
            fail << "#{name}: no anchor carries aria-current=page"
          elsif marked.none? { |a| a.include?(current_href) }
            fail << "#{name}: aria-current is not on #{current_href}"
          end
        elsif !marked.empty?
          fail << "#{name}: aria-current emitted with nothing current"
        end
      end

      if fail.empty?
        puts "OK: navbar anchors separate every attribute in both aria-current branches"
        exit 0
      else
        puts "::error::navigation/navbar.html emits attributes with no separating whitespace"
        fail.each { |f| puts "  #{f}" }
        exit 1
      end
    '
    then
        log_success "navbar anchors separate every attribute"
        return 0
    else
        log_error "navbar attribute-whitespace check failed (see above)"
        return 1
    fi
}

test_sidebar_offcanvas_layout_gate() {
    log_info "Testing sidebar offcanvas layout gate (issues #373, #570)..."

    cd "$PROJECT_ROOT"

    if ! command -v python3 &>/dev/null; then
        log_warning "python3 not available for the sidebar offcanvas gate check"
        return 0
    fi

    if python3 - <<'PYEOF'
import re, sys, pathlib

layouts_dir = pathlib.Path("_layouts")
cfg_path = pathlib.Path("_includes/navigation/sidebar-config.html")
cfg = cfg_path.read_text(encoding="utf-8")

KEY = "renders_sidebar_offcanvas"
errors = []

# ---------------------------------------------------------------------------
# 1. The gate asks the LAYOUT CHAIN, not a hard-coded list of theme layouts.
#    The list fails closed for every consumer layout that extends default
#    (issue #570): #tocContents rendered, #tocFab did not.
# ---------------------------------------------------------------------------
if "_sidebar_offcanvas_layouts" in cfg:
    errors.append(
        "::error file=%s::the hard-coded _sidebar_offcanvas_layouts list is back. It only "
        "knows the theme's own layout names, so a consumer layout that extends default gets "
        "the offcanvas and no way to open it (issue #570). Gate on "
        "`layout.%s` instead." % (cfg_path, KEY)
    )
if not re.search(r"\{%-?\s*if\s+layout\." + KEY + r"\s*-?%\}", cfg):
    errors.append(
        "::error file=%s::expected the gate `{%%- if layout.%s -%%}`; "
        "sidebar_offcanvas_rendered must come from the merged layout front matter." % (cfg_path, KEY)
    )

# ---------------------------------------------------------------------------
# 2. Front matter of every layout: its `layout:` parent and whether it declares
#    the key. Jekyll deep-merges layout data down the chain, so declaring it on
#    default.html alone covers every descendant, consumer layouts included.
# ---------------------------------------------------------------------------
parent, declares = {}, set()
for f in sorted(layouts_dir.glob("*.html")):
    head = f.read_text(encoding="utf-8", errors="replace")[:900]
    fm = head.split("---", 2)[1] if head.startswith("---") else head
    pm = re.search(r'^layout:\s*(\S+)\s*$', fm, re.M)
    parent[f.stem] = pm.group(1) if pm else None
    km = re.search(r'^' + KEY + r':\s*(\S+)\s*$', fm, re.M)
    if km and km.group(1).lower() == "true":
        declares.add(f.stem)

def reaches_default(name, seen=None):
    """True when name is `default` or inherits from it (cycle-safe)."""
    seen = seen or set()
    if name in seen or name not in parent:
        return False
    if name == "default":
        return True
    seen.add(name)
    p = parent[name]
    return bool(p) and reaches_default(p, seen)

# default.html is the layout that emits #bdSidebar / #tocContents, so it is the
# one that must declare the key.
if "default" not in declares:
    errors.append(
        "::error file=_layouts/default.html::default.html must declare `%s: true` in its front "
        "matter — it is the layout that emits #bdSidebar/#tocContents, and the merge is what "
        "lets consumer layouts inherit the toggles (issue #570)." % KEY
    )

# Nothing outside the default chain may declare it: that would re-create #373's
# dead toggle pointing at an offcanvas the layout never renders.
stray = sorted(n for n in declares if not reaches_default(n))
if stray:
    errors.append(
        "::error::these layouts declare `%s` but their `layout:` chain never reaches "
        "default.html, so they render no offcanvas and their toggles would point at nothing "
        "(issue #373): %s" % (KEY, ", ".join(stray))
    )

if errors:
    for e in errors:
        print(e)
    sys.exit(1)

inherit = sorted(n for n in parent if reaches_default(n))
print("OK - layout.%s gates the offcanvas toggles; declared by %s, inherited by %s"
      % (KEY, ", ".join(sorted(declares)), ", ".join(inherit)))
PYEOF
    then
        log_success "Sidebar offcanvas gate is driven by the layout chain, not a layout-name list"
    else
        log_error "Sidebar offcanvas layout gate is wrong (issues #373, #570)"
        return 1
    fi
}

test_design_token_parity() {
    log_info "Testing design-token parity (theme vs Claude Design mirror)..."

    cd "$PROJECT_ROOT"

    if command -v ruby &>/dev/null; then
        if ruby scripts/design-system-check.rb; then
            log_success "Design tokens in lockstep with _design-system/ mirror"
        else
            log_error "Design-token drift detected (see _design-system/SYNC.md)"
            return 1
        fi
    else
        log_warning "Ruby not available for design-token parity check"
    fi

    return 0
}

# The token package (packages/tokens) has to say what the theme says: its own
# tests compare its source with the mirror, the skins and the kit in studio/,
# and fail when the committed dist/ is stale. Separate from the parity check
# above, which test_core_checks.sh runs against a fixture without packages/.
test_token_package() {
    log_info "Testing the design-token package (packages/tokens, packages/cli)..."

    cd "$PROJECT_ROOT"

    if ! command -v node &>/dev/null; then
        log_warning "Node not available for the token package tests"
        return 0
    fi

    # Files, not directories: Node versions differ on `node --test <dir>`.
    local output
    if output=$(node --test packages/tokens/test/*.test.mjs packages/cli/test/*.test.mjs 2>&1); then
        log_success "Token package matches the theme and its dist/ is current"
    else
        echo "$output" | tail -40
        log_error "Token package tests failed (run: node --test packages/tokens/test/*.test.mjs packages/cli/test/*.test.mjs)"
        return 1
    fi
}

test_javascript_syntax() {
    log_info "Testing JavaScript syntax..."
    
    cd "$PROJECT_ROOT"
    
    if [[ -d "assets/js" ]]; then
        if command -v node &>/dev/null; then
            find "assets/js" -name "*.js" | while read -r js_file; do
                if node --check "$js_file" &>/dev/null; then
                    log_success "JavaScript file valid: $(basename "$js_file")"
                else
                    log_error "JavaScript syntax error in: $js_file"
                    return 1
                fi
            done
        else
            log_warning "Node.js not available for JavaScript syntax check"
        fi
    fi
    
    return 0
}

test_wizard_store_sandbox() {
    log_info "Testing the Site Builder proxy sandbox (wizard-store.mjs)..."

    cd "$PROJECT_ROOT"

    if ! command -v node &>/dev/null; then
        log_warning "Node.js not available for the wizard-store sandbox test"
        return 0
    fi

    # Pins the allow-list / path / overwrite rules promised in
    # .github/instructions/ai-chat.instructions.md §9. Runs against a temp
    # target root, so it never touches real files.
    if node test/test_wizard_store.mjs > "$TEST_RESULTS_DIR/wizard_store.log" 2>&1; then
        log_success "wizard-store sandbox rules hold ($(grep -c '✓' "$TEST_RESULTS_DIR/wizard_store.log") checks)"
        return 0
    fi

    log_error "wizard-store sandbox test failed — see $TEST_RESULTS_DIR/wizard_store.log"
    tail -20 "$TEST_RESULTS_DIR/wizard_store.log"
    return 1
}

test_chat_providers() {
    log_info "Testing the chat proxy provider layer (providers.js, credential-store.mjs)..."

    cd "$PROJECT_ROOT"

    if ! command -v node &>/dev/null; then
        log_warning "Node.js not available for the chat provider test"
        return 0
    fi

    # Pins the Claude ⇄ Grok translation, provider/model pinning and the
    # session-credential rules (ai-chat.instructions.md §10–11) against a
    # local mock upstream — no network, no real key.
    if node test/test_providers.mjs > "$TEST_RESULTS_DIR/chat_providers.log" 2>&1; then
        log_success "chat provider layer holds ($(grep -c '✓' "$TEST_RESULTS_DIR/chat_providers.log") checks)"
        return 0
    fi

    log_error "chat provider test failed — see $TEST_RESULTS_DIR/chat_providers.log"
    tail -20 "$TEST_RESULTS_DIR/chat_providers.log"
    return 1
}

#
# MAIN TEST EXECUTION
#

run_core_tests() {
    log_info "Starting core test suite..."
    
    # Setup test environment
    mkdir -p "$TEST_RESULTS_DIR"
    
    # Unit Tests
    log_info "=== UNIT TESTS ==="
    run_test "File Structure Validation" "test_file_structure" "unit"
    run_test "YAML Syntax Validation" "test_yaml_syntax" "unit"
    run_test "Gemspec Validity" "test_gemspec_validity" "unit"
    run_test "Package.json Validity" "test_package_json_validity" "unit"
    run_test "Version Consistency" "test_version_consistency" "unit"
    run_test "Plugin Unit Specs" "test_plugin_unit_specs" "unit"
    run_test "Core Check Meta-Specs" "test_core_check_specs" "unit"
    run_test "Sidebar Offcanvas Layout Gate" "test_sidebar_offcanvas_layout_gate" "unit"
    run_test "Background Image Include Contract" "test_background_image_include_contract" "unit"
    run_test "Preview Path Join" "test_preview_path_join" "unit"
    run_test "Navbar Attribute Whitespace" "test_navbar_attribute_whitespace" "unit"
    run_test "Attribute Whitespace In Markup" "test_attribute_whitespace_in_markup" "unit"
    run_test "Developer Doc Banners Are Liquid" "test_developer_doc_banners_are_liquid" "unit"
    run_test "Theme Color Fallback" "test_theme_color_fallback_without_config" "unit"
    run_test "Consumer 404 Gates (favicon, tag badges)" "test_consumer_404_gates" "unit"
    run_test "Page Feedback Issue Template" "test_page_feedback_template" "unit"
    run_test "Fleet Assist Gate" "test_fleet_assist_gate" "unit"
    run_test "Cookie Consent Gate" "test_cookie_consent_gate" "unit"
    run_test "Source Links (pager template, collections_dir)" "test_source_links" "unit"
    run_test "Newsletter Gate" "test_newsletter_gate" "unit"
    run_test "Section Topic Limits" "test_section_topic_limits" "unit"
    run_test "Social Preview Image (SVG → raster)" "test_social_preview_image" "unit"
    run_test "Build Overlay Recipe" "test_build_overlay_recipe" "unit"
    run_test "Content Liquid Raw-Protected" "test_content_liquid_is_raw_protected" "unit"
    run_test "Preview Generator Unit Specs" "test_preview_generator_unit_specs" "unit"
    
    # Integration Tests
    log_info "=== INTEGRATION TESTS ==="
    run_test "Bundle Install" "test_bundle_install" "integration"
    run_test "Jekyll Build Process" "test_jekyll_build" "integration"
    run_test "Gem Build Process" "test_gem_build" "integration"
    
    # Validation Tests
    log_info "=== VALIDATION TESTS ==="
    run_test "Liquid Template Validation" "test_liquid_templates" "validation"
    run_test "Giscus Comments Configuration" "test_giscus_comments" "validation"
    run_test "Giscus Config Overlay" "test_giscus_config" "validation"
    run_test "Favicon and Analytics Wiring" "test_favicon_wiring" "validation"
    run_test "Showcase Demo Links (no absolute 404 hazards)" "test_showcase_demo_links" "validation"
    run_test "Cookbook Recipe Collection" "test_recipe_collection" "validation"
    run_test "Sass Compilation" "test_sass_compilation" "validation"
    run_test "Design Token Parity" "test_design_token_parity" "validation"
    run_test "Design Token Package" "test_token_package" "validation"
    run_test "JavaScript Syntax" "test_javascript_syntax" "validation"
    run_test "Site Builder Proxy Sandbox" "test_wizard_store_sandbox" "validation"
    run_test "Chat Proxy Providers (Claude + Grok)" "test_chat_providers" "validation"
}

# Generate test report
generate_test_report() {
    local report_file="$TEST_RESULTS_DIR/core_test_report.json"
    
    log_info "Generating test report..."
    
    # Aggregate all test results
    if command -v jq &>/dev/null; then
        jq -s '{
          timestamp: (.[0].timestamp // now | strftime("%Y-%m-%dT%H:%M:%SZ")),
          test_suite: "zer0-mistakes Core Tests",
          summary: {
            total: '"$TESTS_TOTAL"',
            passed: '"$TESTS_PASSED"',
            failed: '"$TESTS_FAILED"',
            skipped: '"$TESTS_SKIPPED"',
            success_rate: '$(( TESTS_TOTAL > 0 ? (TESTS_PASSED * 100) / TESTS_TOTAL : 0 ))'
          },
          tests: .
        }' "$TEST_RESULTS_DIR"/core_test_*.json > "$report_file" 2>/dev/null || {
            # Fallback if jq processing fails
            cat > "$report_file" << EOF
{
  "timestamp": "$(date -Iseconds)",
  "test_suite": "zer0-mistakes Core Tests",
  "summary": {
    "total": $TESTS_TOTAL,
    "passed": $TESTS_PASSED,
    "failed": $TESTS_FAILED,
    "skipped": $TESTS_SKIPPED,
    "success_rate": $(( TESTS_TOTAL > 0 ? (TESTS_PASSED * 100) / TESTS_TOTAL : 0 ))
  }
}
EOF
        }
    else
        # Fallback JSON generation without jq
        cat > "$report_file" << EOF
{
  "timestamp": "$(date -Iseconds)",
  "test_suite": "zer0-mistakes Core Tests",
  "summary": {
    "total": $TESTS_TOTAL,
    "passed": $TESTS_PASSED,
    "failed": $TESTS_FAILED,
    "skipped": $TESTS_SKIPPED,
    "success_rate": $(( TESTS_TOTAL > 0 ? (TESTS_PASSED * 100) / TESTS_TOTAL : 0 ))
  }
}
EOF
    fi
    
    log_success "Test report generated: $report_file"
}

# Print final summary
print_test_summary() {
    echo ""
    echo "=========================================="
    echo "  Core Test Results Summary"
    echo "=========================================="
    echo "Timestamp: $(date)"
    echo ""
    echo "Results:"
    echo "  Total Tests: $TESTS_TOTAL"
    echo "  Passed: $TESTS_PASSED"
    echo "  Failed: $TESTS_FAILED"
    echo "  Skipped: $TESTS_SKIPPED"
    echo ""
    if [[ $TESTS_TOTAL -gt 0 ]]; then
        echo "Success Rate: $(( (TESTS_PASSED * 100) / TESTS_TOTAL ))%"
    else
        echo "Success Rate: N/A (no tests run)"
    fi
    echo ""
    echo "Reports saved to: $TEST_RESULTS_DIR/"
    echo "=========================================="
}

# Main execution function
main() {
    parse_arguments "$@"
    
    log_info "Starting zer0-mistakes core test suite"
    log_info "Project root: $PROJECT_ROOT"
    
    # Run all core tests
    run_core_tests
    
    # Generate reports
    generate_test_report
    
    # Print summary
    print_test_summary
    
    # Exit with appropriate code
    if [[ $TESTS_FAILED -gt 0 ]]; then
        log_error "Some core tests failed. Check the reports for details."
        exit 1
    else
        log_success "All core tests passed!"
        exit 0
    fi
}

# Execute main function.
#
# Skipped when this file is SOURCED, so test/test_core_checks.sh can drive
# individual checks against fixtures without running the whole suite.
if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
    main "$@"
fi
