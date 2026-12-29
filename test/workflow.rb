# Check the release boundary without triggering a deployment.
require "yaml"
require "tmpdir"
require "open3"

workflow = YAML.safe_load_file(File.expand_path("../.github/workflows/deploy.yml", __dir__))
# Psych reads the unquoted YAML key "on" as true.
events = workflow["on"] || workflow.fetch(true)
abort "missing verification trigger" unless events.keys.sort == %w[pull_request push workflow_dispatch]
abort "pushes must target main" unless events.dig("push", "branches") == ["main"]
jobs = workflow.fetch("jobs")
build, deploy = jobs.values_at("build", "deploy")
abort "default permissions must be empty" unless workflow["permissions"] == {}
abort "build needs only read access" unless build["permissions"] == {"contents" => "read"}
abort "deploy permissions" unless deploy["permissions"] == {"contents" => "read", "pages" => "write", "id-token" => "write"}
abort "serialize all deploys" unless deploy["concurrency"] == {"group" => "github-pages", "queue" => "max"}
abort "deploy needs a successful build" unless deploy["needs"] == "build"
abort "missing Pages environment" unless deploy.dig("environment", "name") == "github-pages"

steps = build.fetch("steps")
abort "verification failures must stop the build" if build["continue-on-error"] ||
  steps.any? { |step| step["continue-on-error"] }
checkout = steps.find { |step| step["uses"]&.start_with?("actions/checkout@") }
abort "checkout must discard credentials" unless checkout.dig("with", "persist-credentials") == false
(steps + deploy.fetch("steps")).each do |step|
  abort "unpinned action" if step["uses"] && !step["uses"].match?(/@[0-9a-f]{40}\z/)
end
upload = steps.last
abort "upload only after verification" unless upload["uses"]&.start_with?("actions/upload-pages-artifact@")
checks = steps.filter_map { |step| step["run"] unless step["if"] }.join("\n")
abort "require clean package inputs" unless steps.any? { |s| s["run"]&.include?("bash build_site.sh _site/main") && s.dig("env", "RELEASE") == "1" }
["node --test", "bash test/build-site.sh", "bash build_site.sh _site/main",
 "ruby scripts/check-yaml.rb plugins/*/*.yml _site/main/index.yml"].each do |command|
  abort "missing required check #{command}" unless checks.lines.map(&:strip).include?(command)
end
guard = "github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')"
abort "only main pushes and manual runs can publish" unless [upload, deploy].all? { |job| job["if"] == guard }

checkout, check, publish = deploy.fetch("steps")
abort "check main inside deployment lock" unless checkout["uses"]&.start_with?("actions/checkout@") &&
  checkout["with"] == {"ref" => "refs/heads/main", "fetch-depth" => 0, "persist-credentials" => false}
abort "publish only current builds" unless check["id"] == "release" &&
  publish["uses"]&.start_with?("actions/deploy-pages@") && publish["if"] == "steps.release.outputs.current == 'true'"

# Run the workflow's actual decision against local history, without publishing.
Dir.mktmpdir do |dir|
  Dir.chdir(dir) do
    def git(*args)
      out, status = Open3.capture2("git", *args)
      abort "fixture git failed" unless status.success?
      out.strip
    end
    def commit(file)
      FileUtils.mkdir_p(File.dirname(file))
      File.open(file, "a") { |f| f.puts "change" }
      git("add", file)
      git("commit", "-qm", "change")
      git("rev-parse", "HEAD")
    end
    current = lambda do |sha|
      File.write("output", "")
      env = {"GITHUB_SHA" => sha, "GITHUB_OUTPUT" => "output"}
      system(env, "bash", "-eo", "pipefail", "-c", check.fetch("run"), exception: true)
      File.read("output").strip == "current=true"
    end
    git("init", "-q")
    git("config", "user.name", "Tests")
    git("config", "user.email", "test@example.invalid")
    git("config", "commit.gpgsign", "false")
    older = commit("plugins/a/plugin.js")
    events.dig("push", "paths").each do |glob|
      newer = commit(glob.sub("**", "fixture"))
      abort "wrong release for #{glob}" unless current.call(newer) && !current.call(older)
      commit("docs/readme.md")
      abort "docs changed deployment order" unless !current.call(older) && current.call(newer)
      older = newer
    end
  end
end
