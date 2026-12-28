pipeline {
  agent any
  stages {
    stage('Integration') {
      steps {
        dir('cms') {
          sh '''
            set -eu
            export COMPOSE_PROJECT_NAME="polosa-ci-$BUILD_NUMBER"
            export CHANNEL_KEY="$(openssl rand -hex 32)" SERVICE_KEY="$(openssl rand -hex 32)" ALLOW_DEMO=1
            export HOST_PORT=0
            trap 'docker compose down -v' EXIT
            docker compose up --build -d
            origin="http://$(docker compose port gateway 4380)"
            export TEST_URL="$origin"
            curl -fsS --retry 30 --retry-all-errors --retry-delay 1 "$origin/health"
            for i in $(seq 1 30); do
              if curl -fsS -H 'Content-Type: application/json' -d '{"query":"{demoEnabled}"}' "$origin/graphql" | grep -q '"demoEnabled":true'; then break; fi
              sleep 1
            done
            npm test
          '''
        }
      }
    }
  }
}
