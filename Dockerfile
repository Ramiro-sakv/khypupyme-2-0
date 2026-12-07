FROM tailscale/tailscale:v1.106.4@sha256:f35eb2bb8142b452a8f3bd04b163406200c3a28cb11437b539efdec9bad23a9c AS red-privada

FROM node:24-bookworm-slim AS web
WORKDIR /source/web
RUN npm install --global pnpm@11.25.0
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/ ./
RUN pnpm build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS server
WORKDIR /source
COPY global.json ./
COPY server/ server/
RUN dotnet restore server/KhypuPyme.Api/KhypuPyme.Api.csproj --locked-mode
RUN dotnet publish server/KhypuPyme.Api/KhypuPyme.Api.csproj -c Release --no-restore -o /out

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends ncat tini \
    && rm -rf /var/lib/apt/lists/*
COPY --from=red-privada /usr/local/bin/tailscale /usr/local/bin/tailscaled /usr/local/bin/
COPY --from=server /out/ ./
COPY --from=web /source/web/dist/ ./wwwroot/
COPY --chmod=755 scripts/pilot/Start-Render.sh ./Start-Render.sh
ENV ASPNETCORE_URLS=http://0.0.0.0:10000
EXPOSE 10000
USER $APP_UID
ENTRYPOINT ["/usr/bin/tini", "--", "/app/Start-Render.sh"]
