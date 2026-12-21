FROM rust:1-bookworm AS builder
RUN apt-get update && apt-get install -y --no-install-recommends libdbus-1-dev libudev-dev pkg-config && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
RUN cargo build --locked -p perihelion-engine --example validate_strategy
RUN cargo install --locked --version 30.1.0 stellar-cli

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends libdbus-1-3 libudev1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=builder /usr/local/cargo/bin/stellar /usr/local/bin/stellar
COPY --from=builder /app/target/debug/examples/validate_strategy /app/target/debug/examples/validate_strategy
COPY backend ./backend
COPY scripts ./scripts
ENV HOST=0.0.0.0
ENV STELLAR_CONFIG_DIR=/tmp/stellar-config
CMD ["node", "backend/src/server.mjs"]

