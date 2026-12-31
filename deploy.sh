#!/bin/zsh
# Deploys the committed state of this repository to Hostpoint over SSH, using your own SSH key.
# Run from your Mac:
#   ./deploy.sh             https://flieg-simi-flieg.kimiyu.ch
#   ./deploy.sh --dry-run   only show what would change
#
# The game is static: it's tested and built here from a clean copy of the last commit, and dist/ is synced to
# the web root. .htaccess comes from public/; .well-known/ (certificates) on the server is never deleted.
# The records (data/, made by api.php on the first request) lie beside the web root: a deploy doesn't touch them.
set -euo pipefail
cd "$(dirname "$0")"

HOST=pumutuxu@pumutuxu.myhostpoint.ch
SITE=flieg-simi-flieg.kimiyu.ch
DEST=/home/pumutuxu/www/$SITE/public
DRY_RUN=()
for arg in "$@"; do
	case $arg in
		--dry-run) DRY_RUN=(--dry-run --itemize-changes) ;;
		*) echo "Usage: ./deploy.sh [--dry-run]"; exit 1 ;;
	esac
done

if [[ -n $(git status --porcelain --untracked-files=no) ]]; then
	echo "You have uncommitted changes. Commit them first; only committed code is deployed."
	exit 1
fi
[[ -d node_modules ]] || { echo "No node_modules: run npm install first."; exit 1; }

# one SSH connection for the whole deploy, so you're asked for the key's passphrase once
SOCK=$(mktemp -u /tmp/4schanzen-ssh.XXXXXX)
SSH=(ssh -o ControlMaster=auto -o "ControlPath=$SOCK" -o ControlPersist=120)
STAGE=$(mktemp -d)
trap '"${SSH[@]}" -O exit $HOST 2>/dev/null || true; rm -rf "$STAGE"' EXIT
# mktemp makes the folder 700; rsync would copy that onto the web root and lock out the web server
chmod 755 "$STAGE"

"${SSH[@]}" $HOST "test -d $DEST" || { echo "No $DEST on the server, or no connection."; exit 1; }

REV=$(git rev-parse --short HEAD)
git archive HEAD | tar -x -C "$STAGE"
ln -s "$PWD/node_modules" "$STAGE/node_modules"
echo "Testing $REV…"
(cd "$STAGE" && npm test --silent)
echo "Building $REV…"
(cd "$STAGE" && npm run build --silent)
for f in index.html .htaccess api.php models/character-jumper.glb; do
	[[ -f $STAGE/dist/$f ]] || { echo "dist/$f is missing. Check the build."; exit 1; }
done
# folders 755, files 644 (macOS ships openrsync, which has no --chmod)
chmod -R u=rwX,go=rX "$STAGE/dist"

echo "Uploading to $SITE…"
rsync -rlptz --delete "${DRY_RUN[@]}" -e "${SSH[*]}" --exclude '.DS_Store' \
	--filter 'protect /.well-known/***' \
	"$STAGE/dist/" "$HOST:$DEST/"

if (( ${#DRY_RUN} )); then
	echo "Dry run only, nothing was changed."
	exit 0
fi
code=$(curl -s -o /dev/null -m 15 -w '%{http_code}' "https://$SITE/" || true)
echo "Deployed $REV to https://$SITE (answers: $code)"
[[ $code == 200 ]] || { echo "That should be 200. Is the certificate there yet?"; exit 1; }
api=$(curl -s -m 15 -d '{"do":"ticket"}' "https://$SITE/api.php" || true)
[[ $api == *'"ticket"'* ]] || { echo "But the record's server (api.php) doesn't answer as it should: ${api:0:200}"; exit 1; }
