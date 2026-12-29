#!/usr/bin/env bash
# Every build, including the failure cases, runs in a disposable repository.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/repo" "$work/bin"
cp -R build_site.sh scripts plugins "$work/repo/"
cd "$work/repo"
git init -q
git add .
commit() { git -c user.name=Tests -c user.email=test@example.invalid -c commit.gpgsign=false commit -qm "$1"; }
commit initial

fail() { echo "FAIL $*" >&2; exit 1; }
reject() {
    if "$@" >"$work/log" 2>&1; then
        cat "$work/log" >&2
        fail "unexpected success: $*"
    fi
}
build() { bash build_site.sh "$@"; }
check() { ruby scripts/check-yaml.rb plugins/*/*.yml _site/main/index.yml; }

# The ZIP headers must be independent of checkout time and permissions.
checkout_build() {
    local mask=$1 date=$2
    (
        umask "$mask"
        git clone -q . "$work/$mask"
        cd "$work/$mask"
        find plugins -type f -exec touch -d "$date" {} +
        find plugins -type f -printf '%p %m %T@\n' | sort >before
        RELEASE=1 build _site/main
        find plugins -type f -printf '%p %m %T@\n' | sort | diff before -
        git diff --exit-code
    )
}
checkout_build 022 2025-01-01
checkout_build 077 2026-01-01
diff -qr "$work/022/_site" "$work/077/_site"

mkdir unrelated
echo keep >unrelated/sentinel
reject build unrelated
reject build ../out
reject build ''
reject build _site extra
reject build _site/../unrelated
reject build "$work/repo/_site"
ln -s unrelated _site
reject build _site/main
[[ -L _site && ! -e unrelated/main ]]
unlink _site
mkdir _site
ln -s ../unrelated _site/main
reject build _site/main
[[ -L _site/main ]]
unlink _site/main
echo keep >_site/index.yml
reject build
grep -qx keep _site/index.yml
grep -qx keep unrelated/sentinel
mv _site "$work/unrelated-site"

# Invoking by path must never remove or populate the caller's own _site.
mkdir "$work/_site"
echo keep >"$work/_site/sentinel"
(cd "$work"; bash repo/build_site.sh)
grep -qx keep "$work/_site/sentinel"
[[ -f _site/index.yml ]]
ZIPOPT=-m build
build _site/main
build _site/main
check
[[ $(find _site -name '*.zip' | wc -l) == 3 ]]
cp -R _site "$work/good"
echo update >>plugins/pair-qr/README.md
echo update >>plugins/reset-resume/preview.html
RELEASE=1 build _site/main
diff -r "$work/good" _site
git add plugins
commit docs
build _site/main
diff -r "$work/good" _site

failed_build() {
    reject build _site/main
    diff -r "$work/good" _site
}
sed -i '/^  css:/,+1d' plugins/pair-qr/pair-qr.yml
failed_build
grep -q 'pair-qr installed files' "$work/log"
git restore plugins/pair-qr/pair-qr.yml
echo '// local edit' >>plugins/pair-qr/pair-qr.js
RELEASE=1 failed_build
build _site/main
ruby -ryaml -e '
  dirty = YAML.safe_load_file("_site/main/index.yml").select { |entry| entry["version"].end_with?("-dirty") }
  abort "wrong dirty versions" unless dirty.map { |entry| entry["id"] } == ["pair-qr"]
'
reject env RELEASE=1 ruby scripts/check-yaml.rb _site/main/index.yml
git add plugins/pair-qr/pair-qr.js
reject env RELEASE=1 bash build_site.sh _site/main
git restore --staged --worktree plugins/pair-qr/pair-qr.js
build _site/main
diff -r "$work/good" _site
for tool in zip sha256sum git unzip; do
    printf '#!/bin/sh\nexit 1\n' >"$work/bin/$tool"
    chmod +x "$work/bin/$tool"
    PATH="$work/bin:$PATH" failed_build
    unlink "$work/bin/$tool"
done
printf '#!/bin/sh\nprintf "%%064d\\n" 0\n' >"$work/bin/sha256sum"
chmod +x "$work/bin/sha256sum"
PATH="$work/bin:$PATH" failed_build
unlink "$work/bin/sha256sum"
printf '#!/bin/sh\nkill -TERM "$PPID"\nexit 1\n' >"$work/bin/zip"
chmod +x "$work/bin/zip"
PATH="$work/bin:$PATH" failed_build
unlink "$work/bin/zip"
[[ -z $(find . -maxdepth 1 -name '.build-*' -print) ]]

echo keep >_site/main/sentinel
reject build _site/main
grep -qx keep _site/main/sentinel
unlink _site/main/sentinel
mv plugins/pair-qr/qrcode.js "$work/"
failed_build
ln -s "$work/qrcode.js" plugins/pair-qr/qrcode.js
failed_build
unlink plugins/pair-qr/qrcode.js
mv "$work/qrcode.js" plugins/pair-qr/
mv plugins/pair-qr/icons/custom.svg "$work/"
failed_build
mv "$work/custom.svg" plugins/pair-qr/icons/
cp plugins/pair-qr/icons/custom.svg plugins/pair-qr/icons/unrelated.svg
failed_build
unlink plugins/pair-qr/icons/unrelated.svg
cp plugins/reset-resume/reset-resume.yml "$work/manifest"
sed -i '/^ui:/,$d' plugins/reset-resume/reset-resume.yml
echo 'ui: {}' >>plugins/reset-resume/reset-resume.yml
failed_build
mv "$work/manifest" plugins/reset-resume/reset-resume.yml
cp -R plugins/pair-qr plugins/duplicate
failed_build
mv plugins/duplicate "$work/"
mv plugins/reset-resume/reset-resume.yml "$work/"
failed_build
mv "$work/reset-resume.yml" plugins/reset-resume/
cp plugins/pair-qr/pair-qr.yml "$work/manifest"
echo '    - ../reset-resume/reset-resume.js' >>plugins/pair-qr/pair-qr.yml
failed_build
mv "$work/manifest" plugins/pair-qr/pair-qr.yml

index=_site/main/index.yml
archive=_site/main/pair-qr.zip
invalid_index() {
    ruby -ryaml -rdate -e "data = YAML.safe_load(File.read(ARGV[0]), permitted_classes: [Date,Time]); $1; File.write(ARGV[0], YAML.dump(data))" "$index"
    reject check
    cp "$work/good/main/index.yml" "$index"
}
invalid_index 'data.first["sha256"] = "0"*64'
invalid_index 'data.first["path"] = "../pair-qr.zip"'
mv _site/main/reset-resume.zip "$work/"
invalid_index 'data.reject! { |p| p["id"] == "reset-resume" }'
mv "$work/reset-resume.zip" _site/main/
invalid_index 'data << data.first.merge("metadata" => data.first["metadata"].dup)'
echo corrupt >"$archive"
bad_archive() {
    # Keep the digest correct to exercise the ZIP checks themselves.
    invalid_index 'require "digest"; data.find { |p| p["id"] == "pair-qr" }["sha256"] = Digest::SHA256.file("_site/main/pair-qr.zip").hexdigest'
    cp "$work/good/main/pair-qr.zip" "$archive"
}
bad_archive
zip -qd "$archive" icons/custom.svg
bad_archive
# Even a complete archive must preserve sorted order.
zip -qd "$archive" icons/custom.svg
(cd plugins/pair-qr; zip -qX ../../"$archive" icons/custom.svg)
bad_archive
for extra in README.md preview.html unit.test.js; do
    echo junk >"$extra"
    zip -q "$archive" "$extra"
    bad_archive
done
mv plugins/pair-qr/pair-qr.js "$work/"
ln -s "$work/pair-qr.js" plugins/pair-qr/pair-qr.js
(cd plugins/pair-qr; zip -qd ../../"$archive" pair-qr.js; zip -qy ../../"$archive" pair-qr.js)
unlink plugins/pair-qr/pair-qr.js
mv "$work/pair-qr.js" plugins/pair-qr/
bad_archive
check
echo "Package and failure tests passed."
