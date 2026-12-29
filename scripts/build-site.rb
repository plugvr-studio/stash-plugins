# Invoked by build_site.sh. Keep the staging area on the output filesystem
# so promotion and rollback are directory renames, never recursive copies.
require_relative "check-yaml"
require "fileutils"
require "tmpdir"

Dir.chdir(File.expand_path("..", __dir__))
abort "Usage: bash build_site.sh [_site|_site/main]" unless [[], ["_site"], ["_site/main"]].include?(ARGV)
destination = ARGV.first || "_site"

def check_previous(site)
  abort "Refusing symlink #{site}" if File.symlink?(site)
  return unless File.exist?(site)
  if Dir.children(site) == ["main"]
    site = File.join(site, "main")
    abort "Refusing symlink #{site}" if File.symlink?(site)
  end
  # Never assume that a pre-existing directory is ours. Its index must
  # account for every file and digest, even when the source has since changed.
  check_layout(site) unless Dir.empty?(site)
end

def package(output, work)
  entries = manifests.map do |path|
    entry = index_entry(path)
    archive = File.expand_path(entry.fetch("path"), output)
    puts "Packaging #{path}"
    # -X omits extra fields but retains DOS time and Unix permissions.
    # Normalize only private copies, never the checked-out files.
    stage = File.join(work, "stage", entry.fetch("id"))
    files = package_files(path)
    stamp = Time.utc(2000)
    files.each do |name|
      copy = File.join(stage, name)
      FileUtils.mkdir_p(File.dirname(copy))
      FileUtils.copy_file(File.join(File.dirname(path), name), copy)
      File.chmod(0644, copy)
      File.utime(stamp, stamp, copy)
    end
    run!("zip", "-qX", archive, *files, chdir: stage)
    digest = run!("sha256sum", archive).split.first
    abort "Missing checksum for #{archive}" unless digest&.match?(/\A[0-9a-f]{64}\z/)
    entry.merge("sha256" => digest)
  end
  File.write(File.join(output, "index.yml"), YAML.dump(entries))
  check_release(output)
end

check_previous("_site")
work = Dir.mktmpdir(".build-", ".")
previous = File.join(work, "previous")
begin
  output = File.join(work, destination)
  FileUtils.mkdir_p(output)
  package(output, work)
  if File.exist?("_site")
    File.rename("_site", previous)
    # Check what actually moved in case the old site changed during build.
    check_previous(previous)
  end
  File.rename(File.join(work, "_site"), "_site")
  promoted = true
ensure
  # Also restore the old site on interruption between the two renames.
  # If rollback itself fails, leave the backup in place for recovery.
  File.rename(previous, "_site") if !promoted && (File.exist?(previous) || File.symlink?(previous))
  FileUtils.remove_entry(work)
end
