FROM node:24-bookworm
ENV pnpm_config_manage_package_manager_versions=false
RUN corepack disable && npm install -g pnpm@12.4.2 && pnpm --version
RUN git config --system --add safe.directory '*'
