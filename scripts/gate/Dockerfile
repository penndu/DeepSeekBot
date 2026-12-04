FROM node:24.21.0-bookworm@sha256:3d27e5c11e5786e309ec3e03f93ae536eb36e6e5eb3714d5eb3300a36157add0
ENV pnpm_config_manage_package_manager_versions=false
RUN corepack disable && npm install -g pnpm@12.4.2 && pnpm --version
RUN git config --system --add safe.directory '*'
