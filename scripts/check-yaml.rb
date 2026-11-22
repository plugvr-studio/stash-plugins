# Checks the YAML that Stash reads: each plugin's manifest and the index.yml
# that build_site.sh writes. Each must parse, and the fields Stash shows as text
# must come out as text (a bare `yes` or `2.0` would not). deploy.yml runs it
# after the build:
#   ruby scripts/check-yaml.rb plugins/*/*.yml _site/main/index.yml
require "yaml"
require "date"

def load_yaml(path)
  YAML.safe_load(File.read(path), permitted_classes: [Date, Time])
rescue Psych::Exception => e
  abort "FAIL #{path} is not valid YAML: #{e.message}"
end

def require_text(path, field, value)
  return if value.is_a?(String) && !value.empty?
  abort "FAIL #{path}: #{field} is #{value.inspect}, not text"
end

abort "Usage: ruby scripts/check-yaml.rb FILE..." if ARGV.empty?

ARGV.each do |path|
  data = load_yaml(path)
  if File.basename(path) == "index.yml"
    abort "FAIL #{path} is not a list of plugins" unless data.is_a?(Array) && !data.empty?
    data.each_with_index do |entry, i|
      abort "FAIL #{path}: entry #{i + 1} is not a mapping" unless entry.is_a?(Hash)
      %w[id name version].each do |key|
        require_text(path, "entry #{i + 1} #{key}", entry[key])
      end
      metadata = entry["metadata"].is_a?(Hash) ? entry["metadata"] : {}
      require_text(path, "entry #{i + 1} metadata.description", metadata["description"])
    end
  else
    abort "FAIL #{path} is not a mapping" unless data.is_a?(Hash)
    %w[name description version].each { |key| require_text(path, key, data[key]) }
  end
  puts "ok #{path}"
end
