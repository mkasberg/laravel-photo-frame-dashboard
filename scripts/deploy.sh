#!/usr/bin/env bash
# Deploys the committed HEAD to a Docker host as a Dockge stack: builds the image on the host from
# `git archive`, writes the stack's compose.yaml to $DEPLOY_STACKS/$DEPLOY_STACK, and starts it.
# Needs SSH access to the host as a user in its docker group.
#
# Configure in the environment or in .env (which is git-ignored, so your home network stays private):
#   DEPLOY_HOST=user@192.168.0.50   (required)
#   DEPLOY_PORT=8000                (port the dashboard is served on)
#   DEPLOY_URL=http://host:8000     (address you open it at; defaults to DEPLOY_HOST and DEPLOY_PORT)
#   DEPLOY_STACK=home-hq            (stack name in Dockge)
#   DEPLOY_STACKS=/opt/stacks       (Dockge's stacks directory)
# and passes on the dashboard's own settings, when set:
#   WEATHER_LATITUDE, WEATHER_LONGITUDE, IMMICH_URL, IMMICH_API_KEY, HOME_ASSISTANT_URL,
#   HOME_ASSISTANT_TOKEN, HOME_ASSISTANT_THERMOSTAT, HOME_ASSISTANT_SENSORS, HOME_ASSISTANT_SHOPPING_LISTS,
#   CLAUDE_OAUTH_REFRESH_TOKEN, CLAUDE_PLAN, MUSE_PLAN (see .env.example)
# They are written into the stack's compose.yaml on the host, so Dockge shows them. household.toml, when
# there is one, is copied beside it and mounted into the container.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -f .env ]; then
    while IFS='=' read -r key value; do
        # A value with an apostrophe, like a "Kids' room" name, must be double-quoted for the app's .env reader.
        if [[ $value == \"*\" ]]; then value=${value:1:-1}; fi
        [ -z "${!key:-}" ] && export "$key=$value"
    done < <(grep -E '^(DEPLOY|WEATHER|IMMICH|HOME_ASSISTANT|CLAUDE|MUSE)_[A-Z_]+=' .env)
fi

: "${DEPLOY_HOST:?Set DEPLOY_HOST (e.g. user@192.168.0.50) in the environment or .env}"
port=${DEPLOY_PORT:-8000}
stack=${DEPLOY_STACK:-home-hq}
stacks=${DEPLOY_STACKS:-/opt/stacks}
url=${DEPLOY_URL:-http://${DEPLOY_HOST#*@}:$port}
image="$stack:latest"
revision=$(git rev-parse --short HEAD)

settings=""
for key in WEATHER_LATITUDE WEATHER_LONGITUDE IMMICH_URL IMMICH_API_KEY \
    HOME_ASSISTANT_URL HOME_ASSISTANT_TOKEN HOME_ASSISTANT_THERMOSTAT HOME_ASSISTANT_SENSORS \
    HOME_ASSISTANT_SHOPPING_LISTS \
    CLAUDE_OAUTH_REFRESH_TOKEN CLAUDE_PLAN MUSE_PLAN; do
    # A single-quoted YAML string escapes ' as '', for names like "Kids' room"...
    if [ -n "${!key:-}" ]; then settings+=$'\n'"            $key: '${!key//\'/\'\'}'"; fi
done

household=""
if [ -f household.toml ]; then
    household=$'\n'"            - ./household.toml:/app/household.toml:ro"
fi

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "Note: uncommitted changes are not deployed; deploying $revision." >&2
fi

echo "Building $image ($revision) on $DEPLOY_HOST..."
git archive --format=tar HEAD |
    ssh "$DEPLOY_HOST" "docker build --label org.opencontainers.image.revision=$revision -t $image -"

# /opt/stacks is usually root-owned; the docker group can create the stack directory without sudo.
ssh "$DEPLOY_HOST" "test -d $stacks/$stack || docker run --rm --user 0 --entrypoint install \
    -v $stacks:/stacks $image -d -o \$(id -u) -g \$(id -g) /stacks/$stack"

if [ -n "$household" ]; then
    ssh "$DEPLOY_HOST" "cat > $stacks/$stack/household.toml && chmod 644 $stacks/$stack/household.toml" < household.toml
fi

ssh "$DEPLOY_HOST" "cat > $stacks/$stack/compose.yaml" <<YAML
# Written by scripts/deploy.sh, which builds the image on this host from the repository.
services:
    home-hq:
        image: $image
        pull_policy: never
        restart: unless-stopped
        ports:
            - '$port:8000'
        environment:
            # Requests for any other host get 400 Bad Request.
            APP_URL: $url$settings
        volumes:
            - storage:/app/storage$household

volumes:
    storage:
YAML

ssh "$DEPLOY_HOST" "cd $stacks/$stack && docker compose up -d --remove-orphans"
echo "Deployed $revision: $url/"
