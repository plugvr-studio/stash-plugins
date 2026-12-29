# ruby scripts/check-yaml.rb plugins/*/*.yml _site/main/index.yml
# Shared with the builder. Always discover the full source inventory so
# dropping a manifest argument cannot make an incomplete release pass.
require "date"
require "digest"
require "find"
require "json"
require "open3"
require "yaml"

# Do not inherit Info-ZIP options such as -m (delete input files).
%w[ZIP ZIPOPT UNZIP UNZIPOPT ZIPINFO ZIPINFOOPT].each { |key| ENV.delete(key) }

def run!(*command, **options)
  out, err, status = Open3.capture3({ "TZ" => "UTC0", "LC_ALL" => "C" }, *command, **options, binmode: true)
  abort "FAIL #{command.join(' ')}: #{err}" unless status.success?
  out
end

def regular!(path)
  abort "FAIL unsafe or missing file #{path}" unless File.file?(path) && File.realpath(path) == File.expand_path(path)
end

def load_yaml(path)
  regular!(path)
  YAML.safe_load(File.read(path), permitted_classes: [Date, Time])
rescue Psych::Exception => e
  abort "FAIL #{path} is not valid YAML: #{e.message}"
end

def manifest(path)
  data = load_yaml(path)
  abort "FAIL #{path} is not a mapping" unless data.is_a?(Hash)
  %w[name description version].each do |key|
    abort "FAIL #{path}: expected text in #{key}" unless data[key].is_a?(String) && !data[key].empty?
  end
  data
end

ID = /\A[a-zA-Z0-9][a-zA-Z0-9_-]*\z/

def manifests
  abort "FAIL plugins is a symlink" if File.symlink?("plugins")
  paths = Dir.children("plugins").sort.map do |name|
    dir = File.join("plugins", name)
    abort "FAIL unsafe plugin directory #{dir}" unless ID.match?(name) && !File.symlink?(dir)
    files = Dir.children(dir).grep(/\.yml\z/)
    abort "FAIL expected one manifest in #{dir}" unless files.one? && ID.match?(File.basename(files.first, ".yml"))
    File.join(dir, files.first)
  end
  ids = paths.map { |path| File.basename(path, ".yml") }
  abort "FAIL empty or duplicate plugin IDs" if ids.empty? || ids.uniq != ids
  paths
end

# Compare the bytes we ship with HEAD, including staged, ignored and
# untracked inputs. A status check alone can miss newly declared assets.
def dirty_package?(path)
  files = package_files(path).map { |file| File.join(File.dirname(path), file) }
  committed = run!("git", "ls-tree", "-z", "HEAD", "--", *files).split("\0").to_h do |line|
    info, name = line.split("\t", 2)
    [name, info.split.last]
  end
  actual = run!("git", "hash-object", "--no-filters", "--", *files).lines(chomp: true)
  committed != files.zip(actual).to_h
end

def index_entry(path)
  data = manifest(path)
  id = File.basename(path, ".yml")
  dir = File.dirname(path)
  # A docs-only commit must not offer users a plugin update.
  revision, date = run!("git", "log", "-1", "--pretty=format:%h|%ad", "--date=format-local:%F %T",
                        "--", dir, ":(exclude)#{dir}/*.md", ":(exclude)#{dir}/preview.html").split("|")
  abort "FAIL no Git metadata for #{path}" unless revision&.match?(/\A[0-9a-f]+\z/) && date&.match?(/\A\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\z/)
  if dirty_package?(path)
    abort "FAIL uncommitted package inputs for #{id}" if ENV["RELEASE"] == "1"
    revision += "-dirty"
  end
  entry = {
    "id" => id, "name" => data["name"], "metadata" => { "description" => data["description"] },
    "version" => "#{data['version']}-#{revision}", "date" => date, "path" => "#{id}.zip"
  }
  dependencies = File.readlines(path).grep(/^# requires:/).flat_map do |line|
    line.delete_prefix("# requires:").split(/[,\s]+/).reject(&:empty?)
  end
  entry["requires"] = dependencies unless dependencies.empty?
  entry
end

def safe_asset!(name)
  unless name.is_a?(String) && name.match?(%r{\A[a-zA-Z0-9_][a-zA-Z0-9_.-]*(/[a-zA-Z0-9_][a-zA-Z0-9_.-]*)*\z}) &&
         !name.match?(%r{(^|[./_-])(tests?|spec|preview|docs?)([./_-]|$)}i)
    abort "FAIL unsafe plugin asset #{name.inspect}"
  end
end

# Only the manifest, declared scripts/styles and static images are shipped.
# Explicitly enumerate assets instead of archiving whole plugin directories.
def package_files(path)
  dir = File.dirname(path)
  ui = manifest(path).fetch("ui")
  unless ui.is_a?(Hash) && ui["javascript"].is_a?(Array) && !ui["javascript"].empty?
    abort "FAIL #{path} must declare the plugin scripts"
  end
  # Stash mounts a directory, so its manifest alone cannot tell us if an
  # individual icon used by the format picker has gone missing.
  if File.basename(path) == "pair-qr.yml"
    icons = File.join(dir, "icons")
    expected = %w[custom.svg plugvr.svg stashxr.svg]
    unless ui["assets"] == { "/icons" => "icons" } &&
           !File.symlink?(icons) && Dir.children(icons).sort == expected
      abort "FAIL expected the three Pair QR icons at /icons"
    end
    expected.each { |name| regular!(File.join(icons, name)) }
  end
  files = [File.basename(path)]
  { "javascript" => ".js", "css" => ".css" }.each do |key, extension|
    ui.fetch(key, []).each do |name|
      safe_asset!(name)
      abort "FAIL unexpected #{key} file #{name}" unless name.end_with?(extension)
      files << name
    end
  end
  ui.fetch("assets", {}).each_value do |folder|
    safe_asset!(folder)
    root = File.join(dir, folder)
    abort "FAIL missing or unsafe #{root}" unless File.directory?(root) && File.realpath(root) == File.expand_path(root)
    assets = []
    Find.find(root, ignore_error: false) do |file|
      abort "FAIL symlink #{file}" if File.symlink?(file)
      next if File.directory?(file)
      name = file.delete_prefix("#{dir}/")
      safe_asset!(name)
      abort "FAIL unexpected static asset #{name}" unless name.match?(/\.(svg|png|jpe?g|gif|webp|ico)\z/i)
      assets << name
    end
    abort "FAIL empty assets directory #{root}" if assets.empty?
    files.concat(assets)
  end
  files.each { |file| regular!(File.join(dir, file)) }
  files.uniq.sort
end

def check_layout(site)
  entries = load_yaml(File.join(site, "index.yml"))
  abort "FAIL expected a nonempty index" unless entries.is_a?(Array) && !entries.empty?
  names = ["index.yml"]
  entries.each do |entry|
    abort "FAIL invalid plugin ID" unless entry.is_a?(Hash) && ID.match?(entry["id"])
    name = "#{entry['id']}.zip"
    abort "FAIL invalid archive path" unless entry["path"] == name
    names << name
    archive = File.join(site, name)
    regular!(archive)
    abort "FAIL digest mismatch for #{name}" unless Digest::SHA256.file(archive).hexdigest == entry["sha256"]
    run!("unzip", "-tqq", archive, "#{entry['id']}.yml")
  end
  abort "FAIL missing, duplicate or unrelated files in #{site}" unless names.sort == Dir.children(site).sort
  entries
end

def check_release(site)
  entries = check_layout(site).to_h { |entry| [entry["id"], entry] }
  manifests.each do |path|
    expected = index_entry(path)
    id = expected.fetch("id")
    entry = entries.delete(id)
    abort "FAIL missing or incorrect index entry for #{id}" unless entry && entry.except("sha256") == expected

    archive = File.join(site, entry.fetch("path"))
    files = package_files(path)
    # Info-ZIP's long listing begins each regular file with '-', a symlink
    # with 'l'. Nothing gets extracted to disk, even from an invalid archive.
    rows = run!("unzip", "-Z", "-l", archive).lines[2...-1]
    names = run!("unzip", "-Z1", archive).lines(chomp: true)
    unless rows.length == files.length && rows.all? { |row| row.start_with?("-") } && names == files
      abort "FAIL unexpected contents in #{archive}"
    end
    contents = files.to_h do |name|
      content = run!("unzip", "-p", archive, name)
      abort "FAIL incorrect #{name} in #{archive}" unless content == File.binread(File.join(File.dirname(path), name))
      [name, content]
    end
    ui = YAML.safe_load(contents.fetch("#{id}.yml")).fetch("ui")
    scripts = ui.fetch("javascript").map { |name| [name, contents.fetch(name)] }
    run!("node", "scripts/check-installed.js", id, stdin_data: JSON.generate([files, scripts]))
  end
  abort "FAIL unexpected plugins: #{entries.keys.join(', ')}" unless entries.empty?
  puts "Verified #{site}/index.yml and archives"
end

if $PROGRAM_NAME == __FILE__
  abort "Usage: ruby scripts/check-yaml.rb FILE..." if ARGV.empty?
  ARGV.each do |path|
    if File.basename(path) == "index.yml"
      check_release(File.dirname(path))
    else
      manifest(path)
      puts "ok #{path}"
    end
  end
end
