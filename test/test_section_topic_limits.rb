# frozen_string_literal: true

# test/test_section_topic_limits.rb — the topic caps of issue #656.
#
# A grid section's filter pills and desktop sidebar used to keep the first 8 /
# 15 topics ALPHABETICALLY (`sub_categories | sort`, then `limit:`), hard-coded.
# They now rank topics by post count (count desc, name asc), take their caps
# from config — `section_topics.pill_limit` (default 8) and
# `section_topics.sidebar_limit` (default 15), with a page's `topics_limit`
# front matter overriding the pill cap — and end the pill row with a "+N more"
# opener when topics are hidden.
#
# The served demo only ever shows the theme's own config, so this builds tiny
# throwaway sites through the real _layouts/section.html and its includes, one
# per config variant, and counts what each renders. `root` is stubbed to
# `{{ content }}` so the probe needs no plugins.
#
# Usage: bundle exec ruby test/test_section_topic_limits.rb   (exit 0 = pass)

require "jekyll"
require "fileutils"
require "tmpdir"

REPO = File.expand_path("..", __dir__)

# 20 topics: "wiki" on 3 posts, "vim" on 2, then 18 one-post topics t01..t18.
# Alphabetically "vim" and "wiki" are the LAST two of 20, so the old
# `sort | limit:` dropped them from every capped list; ranked, they lead.
SINGLES = (1..18).map { |i| format("t%02d", i) }.freeze
POSTS = [
  %w[wiki t01], %w[wiki t02], %w[wiki vim], %w[vim t03],
  *SINGLES.drop(3).each_slice(1).to_a
].freeze

def section_page(extra)
  <<~MD
    ---
    title: Demo
    layout: section
    section_style: grid
    category: Demo
    index: true
    permalink: /demo/
    #{extra}
    ---
  MD
end

def build(config: {}, front_matter: "")
  Dir.mktmpdir("zer0-topics-") do |dir|
    src = File.join(dir, "src")
    FileUtils.mkdir_p(File.join(src, "_layouts"))
    FileUtils.mkdir_p(File.join(src, "_posts", "demo"))
    FileUtils.cp_r(File.join(REPO, "_includes"), File.join(src, "_includes"))
    FileUtils.cp(File.join(REPO, "_layouts", "section.html"), File.join(src, "_layouts", "section.html"))
    File.write(File.join(src, "_layouts", "root.html"), "{{ content }}\n")
    File.write(File.join(src, "_posts", "demo", "2000-01-01-index.md"), section_page(front_matter))
    POSTS.each_with_index do |tags, i|
      File.write(
        File.join(src, "_posts", "demo", format("2024-01-%02d-post-%02d.md", i + 1, i + 1)),
        "---\ntitle: Post #{i + 1}\ncategories: [Demo]\ntags: [#{tags.join(', ')}]\n---\nBody.\n"
      )
    end
    dest = File.join(dir, "_site")
    cfg = Jekyll.configuration(
      { "source" => src, "destination" => dest, "quiet" => true,
        "plugins" => [], "theme" => nil, "safe" => true }.merge(config)
    )
    Jekyll::Site.new(cfg).process
    File.read(File.join(dest, "demo", "index.html"))
  end
end

# The topic pills (not "All"), the "+N more" opener, the desktop sidebar's
# topic buttons and the offcanvas topic buttons, each in document order.
def probe(html)
  pill_row = html[%r{<div class="[^"]*topic-filters.*?</div>\s*</div>}m].to_s
  desktop = html[%r{section-sidebar-desktop.*?</nav>}m].to_s
  offcanvas = html[%r{id="sectionSidebar".*?</nav>}m].to_s
  filters = ->(chunk) { chunk.scan(/data-filter="([^"]+)"/).flatten - ["all"] }
  {
    pills: filters.call(pill_row),
    more: pill_row[%r{<button\b[^>]*data-bs-target="#sectionSidebar"[^>]*>\s*([^<]*?)\s*</button>}m, 1],
    more_has_filter: pill_row.match?(/<button\b[^>]*data-bs-target="#sectionSidebar"[^>]*data-filter=/),
    desktop: filters.call(desktop),
    offcanvas: filters.call(offcanvas)
  }
end

FAILURES = []

def check(label, actual, expected)
  if actual == expected
    puts "  PASS  #{label}"
  else
    FAILURES << label
    puts "  FAIL  #{label}: expected #{expected.inspect}, got #{actual.inspect}"
  end
end

puts "section topic limits (#656)"

default = probe(build)
check "no setting: 8 pills", default[:pills].size, 8
check "no setting: busiest topics lead the pills", default[:pills].first(2), %w[wiki vim]
check "no setting: ties keep name order", default[:pills].drop(2), SINGLES.first(6)
check "no setting: \"+12 more\" opener", default[:more], "+12 more"
check "no setting: the opener is not a filter", default[:more_has_filter], false
check "no setting: 15 desktop sidebar buttons", default[:desktop].size, 15
check "no setting: desktop sidebar ranked like the pills", default[:desktop].first(2), %w[wiki vim]
check "no setting: offcanvas lists all 20", default[:offcanvas].size, 20

config_cap = probe(build(config: { "section_topics" => { "pill_limit" => 4 } }))
check "section_topics.pill_limit: 4 -> 4 pills", config_cap[:pills], %w[wiki vim t01 t02]
check "section_topics.pill_limit: 4 -> \"+16 more\"", config_cap[:more], "+16 more"
check "section_topics.pill_limit: 4 leaves the sidebar at 15", config_cap[:desktop].size, 15

page_cap = probe(build(front_matter: "topics_limit: 4"))
check "front matter topics_limit: 4 -> 4 pills", page_cap[:pills].size, 4

page_wins = probe(build(config: { "section_topics" => { "pill_limit" => 6 } }, front_matter: "topics_limit: 4"))
check "front matter topics_limit beats section_topics.pill_limit", page_wins[:pills].size, 4

sidebar_cap = probe(build(config: { "section_topics" => { "sidebar_limit" => 5 } }))
check "section_topics.sidebar_limit: 5 -> 5 desktop buttons", sidebar_cap[:desktop].size, 5
check "section_topics.sidebar_limit: 5 leaves the offcanvas whole", sidebar_cap[:offcanvas].size, 20

no_more = probe(build(config: { "section_topics" => { "pill_limit" => 20 } }))
check "every topic fits: no \"+N more\" opener", no_more[:more], nil

if FAILURES.empty?
  puts "PASS: section topic limits"
  exit 0
end
puts "FAIL: #{FAILURES.size} check(s)"
exit 1
