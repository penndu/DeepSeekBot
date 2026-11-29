FROM node:24-bookworm
ENV COREPACK_HOME=/opt/corepack PNPM_HOME=/opt/pnpm
RUN corepack enable && corepack prepare pnpm@12.4.2 --activate && pnpm --version && chmod -R a+rX /opt
RUN git config --system --add safe.directory '*'
