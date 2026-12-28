# frozen_string_literal: true

require "jekyll"
require "jekyll-seo-tag"
require "fileutils"
require "minitest/autorun"
require "tmpdir"
require "yaml"

class SocialPreviewImageTest < Minitest::Test
  REPO = File.expand_path("..", __dir__)
  ROOT_URL = "https://example.test/theme"

  def render(pages, settings = {})
    Dir.mktmpdir("zer0-social-preview-") do |directory|
      source = File.realpath(directory)
      %w[content/seo.html components/preview-image.html].each do |include_path|
        target = File.join(source, "_includes", include_path)
        FileUtils.mkdir_p(File.dirname(target))
        FileUtils.cp(File.join(REPO, "_includes", include_path), target)
      end
      FileUtils.mkdir_p(File.join(source, "_layouts"))
      File.write(File.join(source, "_layouts", "probe.html"), <<~LIQUID)
        <!doctype html><html>
        <head>{% seo %}{% include content/seo.html %}</head>
        <body>{% include components/preview-image.html src=page.preview %}{{ content }}</body>
        </html>
      LIQUID
      pages.each do |name, data|
        front_matter = { "layout" => "probe", "title" => name }.merge(data)
        File.write(File.join(source, "#{name}.html"), "#{front_matter.to_yaml}---\n<p>Fixture page</p>\n")
      end
      destination = File.join(source, "_site")
      config = Jekyll.configuration({
        "source" => source, "destination" => destination, "config" => [], "safe" => true,
        "url" => "https://example.test", "baseurl" => "/theme", "strict_front_matter" => true, "quiet" => true
      }.merge(settings))
      Jekyll::Site.new(config).process
      pages.keys.to_h do |name|
        [name, File.read(File.join(destination, "#{name}.html"))]
      end
    end
  end

  def social_images(html)
    html.scan(/<meta (?:property|name)="(og:image|twitter:image)" content="([^"]+)"/)
  end

  def assert_social_image(url, html)
    expected = ["og:image", "twitter:image"].map { |tag| [tag, url] }
    assert_equal expected, social_images(html)
  end

  def test_svg_cover_uses_raster_metadata_and_keeps_the_original_picture
    html = render({
      "companion" => { "preview" => "images/cover.SVG?v=1#cover", "preview_raster" => "images/share.png" },
      "explicit" => {
        "header" => { "og_image" => "https://images.example.test/cover.svg" },
        "og_image" => "https://images.example.test/share.webp?v=2"
      },
      "teaser" => {
        "header" => { "og_image" => "/assets/cover.svgz" }, "preview" => "/assets/teaser.jpg"
      },
      "site" => { "preview" => "/assets/cover.svg", "preview_raster" => "/assets/mistake.svg" },
      "default" => {}
    }, "og_image" => "/assets/cover.svg", "og_image_raster" => "/assets/default.png")

    assert_social_image "#{ROOT_URL}/assets/images/share.png", html.fetch("companion")
    assert_includes html.fetch("companion"), 'src="/theme/assets/images/cover.SVG?v=1#cover"'
    assert_social_image "https://images.example.test/share.webp?v=2", html.fetch("explicit")
    assert_social_image "#{ROOT_URL}/assets/teaser.jpg", html.fetch("teaser")
    assert_social_image "#{ROOT_URL}/assets/default.png", html.fetch("site")
    assert_social_image "#{ROOT_URL}/assets/default.png", html.fetch("default")
  end

  def test_legacy_raster_images_and_plugin_precedence_stay_intact
    html = render({
      "legacy" => { "preview" => "images/legacy.jpg", "preview_raster" => "images/ignored.jpg" },
      "header" => { "header" => { "og_image" => "/covers/header.png" }, "preview" => "images/teaser.jpg" },
      "plugin" => { "image" => "/assets/plugin.png", "preview" => "images/cover.svg", "preview_raster" => "images/share.png" },
      "fallback" => { "preview" => "images/cover.svg" }
    }, "og_image" => "/assets/existing.png")

    assert_social_image "#{ROOT_URL}/assets/images/legacy.jpg", html.fetch("legacy")
    assert_social_image "#{ROOT_URL}/covers/header.png", html.fetch("header")
    assert_social_image "#{ROOT_URL}/assets/plugin.png", html.fetch("plugin")
    assert_social_image "#{ROOT_URL}/assets/existing.png", html.fetch("fallback")
  end

  def test_unusable_svg_metadata_is_omitted_when_no_raster_is_available
    html = render({
      "no-raster" => { "preview" => "images/cover.svg", "preview_raster" => "images/no-raster.svg" }
    }, "og_image" => "/assets/default.svg").fetch("no-raster")

    assert_empty social_images(html)
    assert_includes html, 'src="/theme/assets/images/cover.svg"'
  end
end
