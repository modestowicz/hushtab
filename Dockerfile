# Hushtab server for remote mode: `hushtab serve` with headed Google Chrome on Xvfb.
FROM node:22-bookworm-slim

# Patchright's Chrome installer supports only amd64, so install Google's .deb for this arch (amd64 or arm64).
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl xvfb tini fonts-liberation fonts-noto-color-emoji \
 && curl -fsSL -o /tmp/chrome.deb "https://dl.google.com/linux/direct/google-chrome-stable_current_$(dpkg --print-architecture).deb" \
 && apt-get install -y --no-install-recommends /tmp/chrome.deb \
 && rm -rf /tmp/chrome.deb /var/lib/apt/lists/* \
 && google-chrome --version

WORKDIR /opt/hushtab
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY bin bin
COPY lib lib
COPY sites sites
RUN npm link

COPY docker-entrypoint.sh /usr/local/bin/hushtab-entrypoint
# Xvfb runs as hushtab: create its socket dir as root, sticky like /tmp, as Debian's tmpfiles would.
RUN useradd --create-home --user-group hushtab \
 && mkdir -p /tmp/.X11-unix && chmod 1777 /tmp/.X11-unix \
 && mkdir -p /home/hushtab/.cache \
 && chown hushtab:hushtab /home/hushtab/.cache
USER hushtab
WORKDIR /home/hushtab

# The browser profile (logins and cookies) lives in ~/.cache/hushtab/profile.
VOLUME ["/home/hushtab/.cache"]
ENV HUSHTAB_HOST=0.0.0.0 HUSHTAB_PORT=8931 DISPLAY=:99
EXPOSE 8931
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:' + process.env.HUSHTAB_PORT + '/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
# tini reaps the browser processes that the server leaves behind.
ENTRYPOINT ["tini", "--", "hushtab-entrypoint"]
