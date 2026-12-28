#!/usr/bin/env ruby
# frozen_string_literal: true

# Unit tests for scripts/generate-roadmap.rb Gantt rendering and --validate
# strict checks. These fixtures do not depend on the live _data/roadmap.yml
# being current, so they stay green while a separate docs PR refreshes that
# file.

require 'minitest/autorun'
require 'date'
require 'tmpdir'
require 'fileutils'
require 'yaml'

require_relative '../scripts/generate-roadmap'

class RoadmapGeneratorTest < Minitest::Test
  def same_month_completed
    {
      'version' => '1.3',
      'title' => 'Obsidian Vault Integration',
      'status' => 'completed',
      'section' => 'Completed',
      'start' => '2026-04',
      'end' => '2026-04',
      'released' => '2026-04-24'
    }
  end

  def spanning_completed
    {
      'version' => '0.21',
      'title' => 'Env Switcher',
      'status' => 'completed',
      'section' => 'Completed',
      'start' => '2026-02',
      'end' => '2026-03',
      'released' => '2026-02-01'
    }
  end

  def test_same_month_range_uses_duration
    assert_equal '2026-04, 30d', gantt_range(same_month_completed)
  end

  def test_spanning_range_keeps_end_month
    assert_equal '2026-02, 2026-03', gantt_range(spanning_completed)
  end

  def test_milestone_range_uses_one_day
    milestone = same_month_completed.merge('status' => 'milestone', 'start' => '2027-02', 'end' => '2027-02')
    assert_equal '2027-02, 1d', gantt_range(milestone)
  end

  def test_rendered_chart_has_no_zero_width_bars
    data = {
      'meta' => { 'title' => 'Test Roadmap' },
      'milestones' => [same_month_completed, spanning_completed]
    }
    chart = render_mermaid(data)
    refute_match(/:done, 2026-04, 2026-04/, chart)
    assert_match(/:done, 2026-04, 30d/, chart)
    chart.each_line do |line|
      refute zero_width_gantt_line?(line), "zero-width line: #{line}"
    end
  end

  def test_zero_width_detector_flags_repeated_month
    assert zero_width_gantt_line?('    v1.3 Obsidian :done, 2026-04, 2026-04')
    refute zero_width_gantt_line?('    v1.3 Obsidian :done, 2026-04, 30d')
    refute zero_width_gantt_line?('    v3.0 Stable LTS :milestone, 2027-02, 1d')
  end

  def fresh_data(overrides = {})
    today = Date.today
    month = today.strftime('%Y-%m')
    data = {
      'meta' => { 'updated' => today.to_s },
      'milestones' => [
        {
          'version' => current_series,
          'title' => 'Current Work',
          'status' => 'active',
          'section' => 'Current',
          'start' => month,
          'end' => month
        }
      ]
    }
    data['meta'].merge!(overrides[:meta]) if overrides[:meta]
    data['milestones'] = overrides[:milestones] if overrides[:milestones]
    data
  end

  def current_series
    version = current_gem_version || '1.34.0'
    minor_series(version)
  end

  def test_fresh_aligned_roadmap_has_no_tracking_errors
    errors, = validate_roadmap(fresh_data)
    tracking = errors.grep(/Active milestone|meta.updated|window ended|Zero-width/)
    assert_empty tracking, tracking.join("\n")
  end

  def test_active_milestone_drift_is_an_error
    data = fresh_data
    data['milestones'][0]['version'] = '1.19'
    errors, = validate_roadmap(data)
    assert errors.any? { |e| e.include?('Active milestone is v1.19') }, errors.inspect
  end

  def test_stale_meta_updated_is_an_error
    data = fresh_data(meta: { 'updated' => (Date.today - 200).to_s })
    errors, = validate_roadmap(data)
    assert errors.any? { |e| e.include?('meta.updated') && e.include?('more than') }, errors.inspect
  end

  def test_past_due_planned_window_is_an_error
    data = fresh_data
    data['milestones'] << {
      'version' => '9.0',
      'title' => 'Past Due',
      'status' => 'planned',
      'section' => 'Future',
      'start' => '2020-01',
      'end' => '2020-02'
    }
    errors, = validate_roadmap(data)
    assert errors.any? { |e| e.include?('v9.0') && e.include?('window ended') }, errors.inspect
  end

  def test_released_mismatch_against_real_tag_is_an_error
    tag_date = git_tag_release_date('1.0')
    skip 'git tag v1.0.0 is not available in this checkout' if tag_date.nil?

    data = fresh_data
    data['milestones'] << {
      'version' => '1.0',
      'title' => 'Stable',
      'status' => 'completed',
      'section' => 'Completed',
      'start' => '2026-04',
      'end' => '2026-04',
      'released' => '1999-01-01'
    }
    errors, = validate_roadmap(data)
    assert errors.any? { |e| e.include?('v1.0') && e.include?('does not match git tag date') }, errors.inspect
  end
end
