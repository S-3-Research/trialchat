# apps/web/Dockerfile
# Standalone Next.js image — independent from apps/agent.
# Intended for local Docker Compose dev; production web deploy is Vercel.
FROM node:20-slim AS base
WORKDIR /repo

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/shared-types/package.json packages/shared-types/package.json
COPY packages/recorder-core/package.json packages/recorder-core/package.json
COPY packages/recorder-react/package.json packages/recorder-react/package.json
RUN npm ci --workspace=apps/web --workspace=packages/shared-types --workspace=packages/recorder-core --workspace=packages/recorder-react --include-workspace-root

COPY apps/web apps/web
COPY packages/shared-types packages/shared-types
COPY packages/recorder-core packages/recorder-core
COPY packages/recorder-react packages/recorder-react

WORKDIR /repo/apps/web

EXPOSE 3000

CMD ["npm", "run", "dev"]
