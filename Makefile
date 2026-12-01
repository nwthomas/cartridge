.PHONY: build check clean core core-check core-debug core-if-missing default-library dev fmt fmt-c fmt-check fmt-check-c fmt-check-ts fmt-ts help install i lint lint-c lint-ts migrate preview s3-cors test typecheck

CORE := src/core/wasm/mgba.js
C_SOURCES := $(wildcard native/*.c native/*.h)
CLANG_FORMAT ?= $(if $(shell command -v xcrun),xcrun clang-format,clang-format)

.DEFAULT_GOAL := check

build: core-if-missing ## Build the production app
	bun run build

check: core-if-missing fmt-check lint typecheck test build ## Run everything CI runs

clean: ## Remove build output
	rm -rf build .next

core: ## Build the WebAssembly core
	./scripts/build-core.sh release

core-check: core ## Fail if the committed core is stale
	@if [ -n "$$(git status --porcelain -- src/core/wasm)" ]; then \
		git status --short -- src/core/wasm; \
		echo "core-check: src/core/wasm doesn't match the source. Run \`make core\` and commit it." >&2; \
		exit 1; \
	fi

core-debug: ## Build the core with debug info
	./scripts/build-core.sh debug

core-if-missing:
	@test -f $(CORE) || $(MAKE) core

default-library: ## Set the starter library (DIR=…)
	bun scripts/default-library.ts $(DIR)

dev: core-if-missing ## Start the dev server
	bun run dev

fmt: fmt-ts fmt-c ## Format TypeScript and C

fmt-c: ## Format C
	$(CLANG_FORMAT) -i $(C_SOURCES)

fmt-check: fmt-check-ts fmt-check-c ## Check all formatting

fmt-check-c: ## Check C formatting
	$(CLANG_FORMAT) --dry-run -Werror $(C_SOURCES)

fmt-check-ts: ## Check TypeScript formatting
	bun run fmt:check

fmt-ts: ## Format TypeScript
	bun run fmt

help: ## List commands
	@grep -E '^[a-zA-Z0-9_ -]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'

install i: ## Install dependencies
	git submodule update --init vendor/mgba
	bun install

lint: lint-ts lint-c ## Run all linters

lint-c: ## Lint C
	./scripts/lint-c.sh

lint-ts: ## Lint TypeScript
	bun run lint

migrate: ## Apply database migrations
	bun scripts/migrate.ts

preview: ## Serve the production build
	bun run start

s3-cors: ## Set bucket CORS (ORIGINS=…)
	bun scripts/s3-cors.ts $(ORIGINS)

test: ## Run unit tests
	bun run test

typecheck: ## Type-check TypeScript
	bun run typecheck
