FROM inkline-hand:base
USER root
RUN apt-get update && apt-get install -y --no-install-recommends xdotool imagemagick xclip && rm -rf /var/lib/apt/lists/*
USER node
